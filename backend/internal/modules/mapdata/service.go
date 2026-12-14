package mapdata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"strings"

	"pixo/backend/internal/platform/database"
	"pixo/backend/internal/platform/storage"

	"github.com/google/uuid"
	"gorm.io/datatypes"
	"gorm.io/gorm"
)

var (
	ErrMapNotFound = errors.New("map not found")
	nonSlugRegex   = regexp.MustCompile(`[^a-z0-9-]+`)
)

type TilesetFile struct {
	Filename string
	Data     []byte
}

type CreateCustomMapInput struct {
	OwnerID     uint64
	Name        string
	Description string
	TilemapRaw  []byte
	Tilesets    []TilesetFile
	Thumbnail   []byte
}

type Service struct {
	repo    *Repository
	storage storage.StorageProvider
}

func NewService(repo *Repository, store storage.StorageProvider) *Service {
	return &Service{repo: repo, storage: store}
}

func (s *Service) ListTemplates(ctx context.Context, userID uint64, includeCustom bool) ([]MapSummaryDTO, error) {
	var maps []Map
	var err error
	if includeCustom {
		maps, err = s.repo.ListAvailableForUser(ctx, userID)
	} else {
		maps, err = s.repo.ListTemplates(ctx)
	}
	if err != nil {
		return nil, err
	}
	out := make([]MapSummaryDTO, 0, len(maps))
	for i := range maps {
		out = append(out, ToSummaryDTO(&maps[i]))
	}
	return out, nil
}

func (s *Service) GetDetailByUUID(ctx context.Context, mapUUID string) (MapDetailDTO, error) {
	m, err := s.repo.FindByUUID(ctx, mapUUID)
	if err != nil {
		return MapDetailDTO{}, ErrMapNotFound
	}
	return ToDetailDTO(m), nil
}

func (s *Service) UploadCustomMap(ctx context.Context, in CreateCustomMapInput) (MapDetailDTO, error) {
	validated, err := ValidateTiledJSON(in.TilemapRaw)
	if err != nil {
		return MapDetailDTO{}, err
	}

	mapUUID := uuid.New()

	// Save uploaded tileset images into local storage under maps/<map_uuid>/tilesets/<base>
	uploadedImages := make(map[string]string, len(in.Tilesets))
	for _, ts := range in.Tilesets {
		ext, err := storage.ValidateImageBytes(ts.Data, 10*1024*1024)
		if err != nil {
			return MapDetailDTO{}, fmt.Errorf("invalid tileset image %s: %w", ts.Filename, err)
		}
		base := filepath.Base(ts.Filename)
		if base == "." || base == "/" {
			base = "tileset" + ext
		}
		rel := fmt.Sprintf("maps/%s/tilesets/%s", mapUUID.String(), base)
		pubURL, err := s.storage.Save(ctx, rel, ts.Data)
		if err != nil {
			return MapDetailDTO{}, err
		}
		uploadedImages[strings.ToLower(base)] = pubURL
	}

	// Rewrite tileset image paths in the stored Tiled JSON so Phaser loads them cleanly
	var rawMap map[string]any
	if err := json.Unmarshal(in.TilemapRaw, &rawMap); err != nil {
		return MapDetailDTO{}, err
	}
	var tilesetAssetList []map[string]string
	if tsSlice, ok := rawMap["tilesets"].([]any); ok {
		for _, item := range tsSlice {
			tsObj, ok := item.(map[string]any)
			if !ok {
				continue
			}
			origImage, _ := tsObj["image"].(string)
			baseName := strings.ToLower(filepath.Base(origImage))
			resolved := origImage
			if uploadedURL, found := uploadedImages[baseName]; found {
				resolved = uploadedURL
				tsObj["image"] = uploadedURL
			} else if len(uploadedImages) == 1 && origImage != "" {
				// Fallback if single tileset filename differed slightly
				for _, singleURL := range uploadedImages {
					resolved = singleURL
					tsObj["image"] = singleURL
				}
			}
			tsName, _ := tsObj["name"].(string)
			tilesetAssetList = append(tilesetAssetList, map[string]string{
				"name": tsName,
				"url":  resolved,
			})
		}
	}

	rewrittenJSON, err := json.Marshal(rawMap)
	if err != nil {
		return MapDetailDTO{}, err
	}
	tilesetAssetsJSON, _ := json.Marshal(tilesetAssetList)

	thumbURL := "/assets/maps/startup-office-thumb.png"
	if len(in.Thumbnail) > 0 {
		ext, err := storage.ValidateImageBytes(in.Thumbnail, 4*1024*1024)
		if err != nil {
			return MapDetailDTO{}, fmt.Errorf("invalid thumbnail image: %w", err)
		}
		thumbURL, err = s.storage.Save(ctx, fmt.Sprintf("maps/%s/thumbnail%s", mapUUID.String(), ext), in.Thumbnail)
		if err != nil {
			return MapDetailDTO{}, err
		}
	}

	ownerID := in.OwnerID
	slugBase := strings.Trim(nonSlugRegex.ReplaceAllString(strings.ToLower(in.Name), "-"), "-")
	if slugBase == "" {
		slugBase = "custom-map"
	}
	slug := fmt.Sprintf("%s-%s", slugBase, mapUUID.String()[:8])

	objs := make([]MapObject, 0, len(validated.Objects))
	for _, o := range validated.Objects {
		objs = append(objs, MapObject{
			ObjectType:  o.ObjectType,
			Label:       o.Label,
			TileX:       o.TileX,
			TileY:       o.TileY,
			WidthTiles:  o.WidthTiles,
			HeightTiles: o.HeightTiles,
			ConfigJSON:  datatypes.JSON(o.ConfigJSON),
		})
	}

	m := &Map{
		BasePublicModel: database.BasePublicModel{UUID: mapUUID},
		Name:            strings.TrimSpace(in.Name),
		Slug:            slug,
		Description:     strings.TrimSpace(in.Description),
		ThumbnailURL:    thumbURL,
		IsTemplate:      false,
		OwnerID:         &ownerID,
		TilemapJSON:     datatypes.JSON(rewrittenJSON),
		TilesetAssets:   datatypes.JSON(tilesetAssetsJSON),
		WidthTiles:      validated.WidthTiles,
		HeightTiles:     validated.HeightTiles,
		TileSize:        validated.TileSize,
		Version:         1,
		Objects:         objs,
	}

	if err := s.repo.Create(ctx, m); err != nil {
		return MapDetailDTO{}, err
	}
	return ToDetailDTO(m), nil
}

// CloneTemplateForSpace creates an owned copy of a template map so space owners can place/move objects
// without mutating shared template maps.
func (s *Service) CloneTemplateForSpace(ctx context.Context, sourceMapID uint64, ownerID uint64, spaceSlug string) (*Map, error) {
	src, err := s.repo.FindByID(ctx, sourceMapID)
	if err != nil {
		return nil, ErrMapNotFound
	}
	cloneUUID := uuid.New()
	objs := make([]MapObject, 0, len(src.Objects))
	for _, o := range src.Objects {
		objs = append(objs, MapObject{
			ObjectType:  o.ObjectType,
			Label:       o.Label,
			TileX:       o.TileX,
			TileY:       o.TileY,
			WidthTiles:  o.WidthTiles,
			HeightTiles: o.HeightTiles,
			ConfigJSON:  o.ConfigJSON,
		})
	}
	cloned := &Map{
		BasePublicModel: database.BasePublicModel{UUID: cloneUUID},
		Name:            src.Name + " (" + spaceSlug + ")",
		Slug:            fmt.Sprintf("%s-%s", src.Slug, cloneUUID.String()[:8]),
		Description:     src.Description,
		ThumbnailURL:    src.ThumbnailURL,
		IsTemplate:      false,
		OwnerID:         &ownerID,
		TilemapJSON:     src.TilemapJSON,
		TilesetAssets:   src.TilesetAssets,
		WidthTiles:      src.WidthTiles,
		HeightTiles:     src.HeightTiles,
		TileSize:        src.TileSize,
		Version:         src.Version,
		Objects:         objs,
	}
	if err := s.repo.Create(ctx, cloned); err != nil {
		return nil, err
	}
	return cloned, nil
}

type templateSpec struct {
	Slug         string
	Name         string
	Description  string
	ThumbnailURL string
	File         string
}

const templateAssetVersion = 2

// SeedTemplates idempotently seeds Pixo's built-in template maps from embedded JSON
// and upgrades legacy v1 clones of built-in templates to v2 while preserving space objects.
func SeedTemplates(ctx context.Context, db *gorm.DB) error {
	specs := []templateSpec{
		{
			Slug:         "startup-office",
			Name:         "Startup Office",
			Description:  "Modern open-plan office with reception, 2 glass meeting rooms, quiet focus booth, and cozy lounge.",
			ThumbnailURL: "/assets/maps/startup-office-thumb.png",
			File:         "seeddata/startup-office.json",
		},
		{
			Slug:         "cozy-lounge",
			Name:         "Cozy Lounge",
			Description:  "Warm coworking lounge with focus pod, workshop hall, collaborative whiteboard, and coffee corner.",
			ThumbnailURL: "/assets/maps/cozy-lounge-thumb.png",
			File:         "seeddata/cozy-lounge.json",
		},
		{
			Slug:         "garden-campus",
			Name:         "Garden Campus",
			Description:  "Sunlit courtyard garden flanked by a design studio, glass boardroom, cafe lounge, and garden portals.",
			ThumbnailURL: "/assets/maps/garden-campus-thumb.png",
			File:         "seeddata/garden-campus.json",
		},
		{
			Slug:         "townhall-arena",
			Name:         "Townhall Arena",
			Description:  "All-hands stage with podium, auditorium seating, 2 private breakout rooms, and reception lobby.",
			ThumbnailURL: "/assets/maps/townhall-arena-thumb.png",
			File:         "seeddata/townhall-arena.json",
		},
		{
			Slug:         "indie-loft",
			Name:         "Indie Dev Loft",
			Description:  "Compact brick-and-oak studio for small teams with paired dev desks, call booth, espresso bar, and sofa nook.",
			ThumbnailURL: "/assets/maps/indie-loft-thumb.png",
			File:         "seeddata/indie-loft.json",
		},
	}

	repo := NewRepository(db)
	for _, sp := range specs {
		raw, err := database.SeedDataFS.ReadFile(sp.File)
		if err != nil {
			return fmt.Errorf("read embedded template %s: %w", sp.File, err)
		}
		validated, err := ValidateTiledJSON(raw)
		if err != nil {
			return fmt.Errorf("validate embedded template %s: %w", sp.File, err)
		}
		tilesetAssetsJSON, _ := json.Marshal([]map[string]string{
			{"name": "office_tileset", "url": "/assets/maps/office_tileset.png"},
		})

		existing, err := repo.FindBySlug(ctx, sp.Slug)
		if err == nil && existing != nil {
			existing.Name = sp.Name
			existing.Description = sp.Description
			existing.ThumbnailURL = sp.ThumbnailURL
			existing.TilemapJSON = datatypes.JSON(raw)
			existing.TilesetAssets = datatypes.JSON(tilesetAssetsJSON)
			existing.WidthTiles = validated.WidthTiles
			existing.HeightTiles = validated.HeightTiles
			existing.TileSize = validated.TileSize
			existing.Version = templateAssetVersion
			if err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
				if err := tx.Save(existing).Error; err != nil {
					return err
				}
				if err := tx.Where("map_id = ?", existing.ID).Delete(&MapObject{}).Error; err != nil {
					return err
				}
				for _, o := range validated.Objects {
					obj := MapObject{
						MapID:       existing.ID,
						ObjectType:  o.ObjectType,
						Label:       o.Label,
						TileX:       o.TileX,
						TileY:       o.TileY,
						WidthTiles:  o.WidthTiles,
						HeightTiles: o.HeightTiles,
						ConfigJSON:  datatypes.JSON(o.ConfigJSON),
					}
					if err := tx.Create(&obj).Error; err != nil {
						return err
					}
				}
				return nil
			}); err != nil {
				return err
			}
		} else if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		} else {
			objs := make([]MapObject, 0, len(validated.Objects))
			for _, o := range validated.Objects {
				objs = append(objs, MapObject{
					ObjectType:  o.ObjectType,
					Label:       o.Label,
					TileX:       o.TileX,
					TileY:       o.TileY,
					WidthTiles:  o.WidthTiles,
					HeightTiles: o.HeightTiles,
					ConfigJSON:  datatypes.JSON(o.ConfigJSON),
				})
			}

			m := &Map{
				Name:          sp.Name,
				Slug:          sp.Slug,
				Description:   sp.Description,
				ThumbnailURL:  sp.ThumbnailURL,
				IsTemplate:    true,
				OwnerID:       nil,
				TilemapJSON:   datatypes.JSON(raw),
				TilesetAssets: datatypes.JSON(tilesetAssetsJSON),
				WidthTiles:    validated.WidthTiles,
				HeightTiles:   validated.HeightTiles,
				TileSize:      validated.TileSize,
				Version:       templateAssetVersion,
				Objects:       objs,
			}
			if err := repo.Create(ctx, m); err != nil {
				return err
			}
		}

		// Upgrade any legacy v1 space-cloned maps created from this built-in template
		// while preserving each space's custom interactive objects.
		if err := db.WithContext(ctx).
			Model(&Map{}).
			Where("is_template = ? AND version < ? AND slug LIKE ? AND thumbnail_url = ?",
				false, templateAssetVersion, sp.Slug+"-%", sp.ThumbnailURL).
			Updates(map[string]any{
				"tilemap_json":   datatypes.JSON(raw),
				"tileset_assets": datatypes.JSON(tilesetAssetsJSON),
				"width_tiles":    validated.WidthTiles,
				"height_tiles":   validated.HeightTiles,
				"tile_size":      validated.TileSize,
				"version":        templateAssetVersion,
			}).Error; err != nil {
			return fmt.Errorf("upgrade legacy clones for %s: %w", sp.Slug, err)
		}
	}
	return nil
}
