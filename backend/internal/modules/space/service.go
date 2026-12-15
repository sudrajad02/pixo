package space

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"pixo/backend/internal/modules/mapdata"

	"github.com/google/uuid"
	"gorm.io/datatypes"
)

var (
	ErrSpaceNotFound = errors.New("space not found")
	ErrForbidden     = errors.New("only the space owner can perform this action")
	ErrInvalidInvite = errors.New("invalid invite code")
	slugSanitizer    = regexp.MustCompile(`[^a-z0-9-]+`)
)

// RoomNotifier decouples space service from realtime.Hub to avoid package cycles.
type RoomNotifier interface {
	GetOnlineCount(spaceID uint64) int
	BroadcastMapObjects(spaceID uint64, version int, objects []mapdata.MapObjectDTO)
	CloseRoom(spaceID uint64)
}

type Service struct {
	repo     *Repository
	mapRepo  *mapdata.Repository
	mapSvc   *mapdata.Service
	notifier RoomNotifier
}

func NewService(repo *Repository, mapRepo *mapdata.Repository, mapSvc *mapdata.Service) *Service {
	return &Service{
		repo:    repo,
		mapRepo: mapRepo,
		mapSvc:  mapSvc,
	}
}

func (s *Service) SetRoomNotifier(n RoomNotifier) {
	s.notifier = n
}

func (s *Service) onlineCount(spaceID uint64) int {
	if s.notifier == nil {
		return 0
	}
	return s.notifier.GetOnlineCount(spaceID)
}

func (s *Service) ListForUser(ctx context.Context, userID uint64) ([]SpaceDTO, error) {
	spaces, err := s.repo.ListForUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]SpaceDTO, 0, len(spaces))
	for i := range spaces {
		out = append(out, s.toSpaceDTO(&spaces[i], userID))
	}
	return out, nil
}

func (s *Service) Create(ctx context.Context, ownerID uint64, req CreateSpaceRequest) (SpaceDTO, error) {
	m, err := s.mapRepo.FindByUUID(ctx, req.MapUUID)
	if err != nil {
		return SpaceDTO{}, mapdata.ErrMapNotFound
	}
	if !m.IsTemplate && (m.OwnerID == nil || *m.OwnerID != ownerID) {
		return SpaceDTO{}, ErrForbidden
	}

	maxP := req.MaxParticipants
	if maxP <= 0 {
		maxP = 50
	}
	settings := datatypes.JSON(`{}`)
	if len(req.SettingsJSON) > 0 {
		settings = datatypes.JSON(req.SettingsJSON)
	}

	slug := generateSlug(req.Name)
	inviteCode := generateInviteCode(8)
	now := time.Now().UTC()

	sp := &Space{
		Name:            strings.TrimSpace(req.Name),
		Slug:            slug,
		InviteCode:      inviteCode,
		OwnerID:         ownerID,
		MapID:           m.ID,
		MaxParticipants: maxP,
		SettingsJSON:    settings,
	}
	member := &SpaceMember{
		UserID:     ownerID,
		Role:       RoleOwner,
		LastSeenAt: now,
		JoinedAt:   now,
	}
	if err := s.repo.Create(ctx, sp, member); err != nil {
		return SpaceDTO{}, err
	}

	created, err := s.repo.FindBySlug(ctx, sp.Slug)
	if err != nil {
		return SpaceDTO{}, err
	}
	return s.toSpaceDTO(created, ownerID), nil
}

func (s *Service) GetDetailBySlug(ctx context.Context, slug string, userID uint64) (SpaceDetailDTO, error) {
	sp, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return SpaceDetailDTO{}, ErrSpaceNotFound
	}
	// Authenticated users visiting a space invite URL automatically join as a member
	role := RoleMember
	if sp.OwnerID == userID {
		role = RoleOwner
	}
	_ = s.repo.UpsertMember(ctx, sp.ID, userID, role)

	members, err := s.repo.ListMembers(ctx, sp.ID)
	if err != nil {
		return SpaceDetailDTO{}, err
	}

	memberDTOs := make([]SpaceMemberDTO, 0, len(members))
	for _, m := range members {
		memberDTOs = append(memberDTOs, SpaceMemberDTO{
			UserID:     m.User.UUID.String(),
			Name:       m.User.Name,
			AvatarKey:  m.User.AvatarKey,
			AvatarURL:  m.User.AvatarURL,
			Status:     m.User.Status,
			Role:       m.Role,
			LastSeenAt: m.LastSeenAt,
		})
	}

	return SpaceDetailDTO{
		SpaceDTO:  s.toSpaceDTO(sp, userID),
		MapDetail: mapdata.ToDetailDTO(&sp.Map),
		Members:   memberDTOs,
	}, nil
}

func (s *Service) JoinByCode(ctx context.Context, userID uint64, inviteCode string) (SpaceDTO, error) {
	code := strings.ToUpper(strings.TrimSpace(inviteCode))
	sp, err := s.repo.FindByInviteCode(ctx, code)
	if err != nil {
		return SpaceDTO{}, ErrInvalidInvite
	}

	role := RoleMember
	if sp.OwnerID == userID {
		role = RoleOwner
	}
	if err := s.repo.UpsertMember(ctx, sp.ID, userID, role); err != nil {
		return SpaceDTO{}, err
	}
	return s.toSpaceDTO(sp, userID), nil
}

func (s *Service) Update(ctx context.Context, slug string, userID uint64, req UpdateSpaceRequest) (SpaceDTO, error) {
	sp, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return SpaceDTO{}, ErrSpaceNotFound
	}
	if sp.OwnerID != userID {
		return SpaceDTO{}, ErrForbidden
	}

	if req.Name != nil {
		sp.Name = strings.TrimSpace(*req.Name)
	}
	if req.MapUUID != nil {
		m, err := s.mapRepo.FindByUUID(ctx, *req.MapUUID)
		if err != nil {
			return SpaceDTO{}, mapdata.ErrMapNotFound
		}
		sp.MapID = m.ID
	}
	if req.MaxParticipants != nil {
		sp.MaxParticipants = *req.MaxParticipants
	}
	if len(req.SettingsJSON) > 0 {
		sp.SettingsJSON = datatypes.JSON(req.SettingsJSON)
	}

	if err := s.repo.Save(ctx, sp); err != nil {
		return SpaceDTO{}, err
	}
	updated, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return SpaceDTO{}, err
	}
	return s.toSpaceDTO(updated, userID), nil
}

func (s *Service) Delete(ctx context.Context, slug string, userID uint64) error {
	sp, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return ErrSpaceNotFound
	}
	if sp.OwnerID != userID {
		return ErrForbidden
	}
	if s.notifier != nil {
		s.notifier.CloseRoom(sp.ID)
	}
	return s.repo.Delete(ctx, sp.ID)
}

func (s *Service) EnsureUserAccessBySlug(ctx context.Context, slug string, userID uint64) (*Space, error) {
	sp, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return nil, ErrSpaceNotFound
	}
	role := RoleMember
	if sp.OwnerID == userID {
		role = RoleOwner
	}
	_ = s.repo.UpsertMember(ctx, sp.ID, userID, role)
	return sp, nil
}

// CreateObject adds an interactive object to the space's map (cloning shared template maps on first edit).
func (s *Service) CreateObject(ctx context.Context, slug string, userID uint64, req CreateObjectRequest) (mapdata.MapObjectDTO, error) {
	sp, _, err := s.ensureMutableMap(ctx, slug, userID)
	if err != nil {
		return mapdata.MapObjectDTO{}, err
	}

	wTiles := req.WidthTiles
	if wTiles <= 0 {
		wTiles = 1
	}
	hTiles := req.HeightTiles
	if hTiles <= 0 {
		hTiles = 1
	}
	cfg := datatypes.JSON(`{}`)
	if len(req.ConfigJSON) > 0 {
		cfg = datatypes.JSON(req.ConfigJSON)
	}

	obj := &mapdata.MapObject{
		MapID:       sp.MapID,
		ObjectType:  req.ObjectType,
		Label:       strings.TrimSpace(req.Label),
		TileX:       req.TileX,
		TileY:       req.TileY,
		WidthTiles:  wTiles,
		HeightTiles: hTiles,
		ConfigJSON:  cfg,
	}
	if err := s.mapRepo.CreateObject(ctx, obj); err != nil {
		return mapdata.MapObjectDTO{}, err
	}

	s.broadcastObjects(ctx, sp.ID, sp.MapID)
	return mapdata.ToObjectDTO(obj), nil
}

func (s *Service) UpdateObject(ctx context.Context, slug string, userID uint64, objectUUID string, req UpdateObjectRequest) (mapdata.MapObjectDTO, error) {
	sp, uuidMap, err := s.ensureMutableMap(ctx, slug, userID)
	if err != nil {
		return mapdata.MapObjectDTO{}, err
	}
	if mapped, ok := uuidMap[objectUUID]; ok {
		objectUUID = mapped
	}
	obj, err := s.mapRepo.FindObjectByUUID(ctx, sp.MapID, objectUUID)
	if err != nil {
		return mapdata.MapObjectDTO{}, errors.New("map object not found")
	}

	if req.Label != nil {
		obj.Label = strings.TrimSpace(*req.Label)
	}
	if req.TileX != nil {
		obj.TileX = *req.TileX
	}
	if req.TileY != nil {
		obj.TileY = *req.TileY
	}
	if len(req.ConfigJSON) > 0 {
		obj.ConfigJSON = datatypes.JSON(req.ConfigJSON)
	}
	if err := s.mapRepo.SaveObject(ctx, obj); err != nil {
		return mapdata.MapObjectDTO{}, err
	}

	s.broadcastObjects(ctx, sp.ID, sp.MapID)
	return mapdata.ToObjectDTO(obj), nil
}

func (s *Service) DeleteObject(ctx context.Context, slug string, userID uint64, objectUUID string) error {
	sp, uuidMap, err := s.ensureMutableMap(ctx, slug, userID)
	if err != nil {
		return err
	}
	if mapped, ok := uuidMap[objectUUID]; ok {
		objectUUID = mapped
	}
	obj, err := s.mapRepo.FindObjectByUUID(ctx, sp.MapID, objectUUID)
	if err != nil {
		return errors.New("map object not found")
	}
	if err := s.mapRepo.DeleteObject(ctx, sp.MapID, obj.ID); err != nil {
		return err
	}

	s.broadcastObjects(ctx, sp.ID, sp.MapID)
	return nil
}

func (s *Service) GetWhiteboard(ctx context.Context, slug string, userID uint64, objectUUID string) (WhiteboardStateDTO, error) {
	sp, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return WhiteboardStateDTO{}, ErrSpaceNotFound
	}
	_ = userID
	wb, err := s.repo.GetWhiteboard(ctx, sp.ID, strings.TrimSpace(objectUUID))
	if err != nil {
		return WhiteboardStateDTO{}, err
	}
	if wb == nil || len(wb.ElementsJSON) == 0 {
		return WhiteboardStateDTO{
			ObjectUUID: strings.TrimSpace(objectUUID),
			Elements:   json.RawMessage(`[]`),
		}, nil
	}
	t := wb.UpdatedAt
	return WhiteboardStateDTO{
		ObjectUUID: wb.ObjectUUID,
		Elements:   json.RawMessage(wb.ElementsJSON),
		UpdatedAt:  &t,
	}, nil
}

func (s *Service) SaveWhiteboard(ctx context.Context, slug string, userID uint64, objectUUID string, elements json.RawMessage) (WhiteboardStateDTO, error) {
	sp, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return WhiteboardStateDTO{}, ErrSpaceNotFound
	}
	_ = userID
	cleanUUID := strings.TrimSpace(objectUUID)
	if cleanUUID == "" {
		return WhiteboardStateDTO{}, errors.New("object uuid is required")
	}
	if len(elements) > 5*1024*1024 {
		return WhiteboardStateDTO{}, errors.New("whiteboard payload exceeds 5MB limit")
	}
	var parsed []json.RawMessage
	if err := json.Unmarshal(elements, &parsed); err != nil {
		return WhiteboardStateDTO{}, errors.New("elements must be a JSON array")
	}
	wb, err := s.repo.SaveWhiteboard(ctx, sp.ID, cleanUUID, elements)
	if err != nil {
		return WhiteboardStateDTO{}, err
	}
	t := wb.UpdatedAt
	return WhiteboardStateDTO{
		ObjectUUID: wb.ObjectUUID,
		Elements:   json.RawMessage(wb.ElementsJSON),
		UpdatedAt:  &t,
	}, nil
}

func (s *Service) ensureMutableMap(ctx context.Context, slug string, userID uint64) (*Space, map[string]string, error) {
	sp, err := s.repo.FindBySlug(ctx, slug)
	if err != nil {
		return nil, nil, ErrSpaceNotFound
	}
	if sp.OwnerID != userID {
		return nil, nil, ErrForbidden
	}
	uuidMap := map[string]string{}
	if sp.Map.IsTemplate {
		oldObjs := make([]mapdata.MapObject, len(sp.Map.Objects))
		copy(oldObjs, sp.Map.Objects)
		cloned, err := s.mapSvc.CloneTemplateForSpace(ctx, sp.MapID, userID, sp.Slug)
		if err != nil {
			return nil, nil, err
		}
		for i := 0; i < len(oldObjs) && i < len(cloned.Objects); i++ {
			oldID := oldObjs[i].UUID.String()
			newID := cloned.Objects[i].UUID.String()
			uuidMap[oldID] = newID
			_ = s.repo.RebindWhiteboardObjectUUID(ctx, sp.ID, oldID, newID)
		}
		sp.MapID = cloned.ID
		sp.Map = *cloned
		if err := s.repo.Save(ctx, sp); err != nil {
			return nil, nil, err
		}
	}
	return sp, uuidMap, nil
}

func (s *Service) broadcastObjects(ctx context.Context, spaceID, mapID uint64) {
	if s.notifier == nil {
		return
	}
	m, err := s.mapRepo.FindByID(ctx, mapID)
	if err != nil {
		return
	}
	dtos := make([]mapdata.MapObjectDTO, 0, len(m.Objects))
	for i := range m.Objects {
		dtos = append(dtos, mapdata.ToObjectDTO(&m.Objects[i]))
	}
	s.notifier.BroadcastMapObjects(spaceID, m.Version, dtos)
}

func (s *Service) toSpaceDTO(sp *Space, viewerID uint64) SpaceDTO {
	settings := json.RawMessage(`{}`)
	if len(sp.SettingsJSON) > 0 {
		settings = json.RawMessage(sp.SettingsJSON)
	}
	return SpaceDTO{
		ID:              sp.UUID.String(),
		Name:            sp.Name,
		Slug:            sp.Slug,
		InviteCode:      sp.InviteCode,
		OwnerUUID:       sp.Owner.UUID.String(),
		IsOwner:         sp.OwnerID == viewerID,
		MaxParticipants: sp.MaxParticipants,
		OnlineCount:     s.onlineCount(sp.ID),
		SettingsJSON:    settings,
		Map:             mapdata.ToSummaryDTO(&sp.Map),
		CreatedAt:       sp.CreatedAt,
	}
}

func generateSlug(name string) string {
	base := strings.Trim(slugSanitizer.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if base == "" {
		base = "space"
	}
	if len(base) > 40 {
		base = base[:40]
	}
	suffix := strings.ReplaceAll(uuid.NewString()[:8], "-", "")
	return fmt.Sprintf("%s-%s", base, suffix)
}

func generateInviteCode(length int) string {
	const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	out := make([]byte, length)
	max := big.NewInt(int64(len(charset)))
	for i := 0; i < length; i++ {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			out[i] = charset[i%len(charset)]
			continue
		}
		out[i] = charset[n.Int64()]
	}
	return string(out)
}
