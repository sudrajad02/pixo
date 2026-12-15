package server

import (
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pixo/backend/internal/config"
	"pixo/backend/internal/modules/auth"
	"pixo/backend/internal/modules/chat"
	"pixo/backend/internal/modules/mapdata"
	"pixo/backend/internal/modules/media"
	"pixo/backend/internal/modules/realtime"
	"pixo/backend/internal/modules/space"
	"pixo/backend/internal/modules/user"
	"pixo/backend/internal/platform/jwt"
	"pixo/backend/internal/platform/livekit"
	"pixo/backend/internal/platform/middleware"
	"pixo/backend/internal/platform/response"
	"pixo/backend/internal/platform/storage"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type App struct {
	Router *gin.Engine
	Hub    *realtime.Hub
}

func MigrateAll(db *gorm.DB) error {
	return db.AutoMigrate(
		&user.User{},
		&auth.RefreshToken{},
		&mapdata.Map{},
		&mapdata.MapObject{},
		&space.Space{},
		&space.SpaceMember{},
		&space.WhiteboardState{},
		&chat.Message{},
	)
}

func NewApp(cfg config.Config, db *gorm.DB, store storage.StorageProvider, logger *slog.Logger) *App {
	if cfg.IsProduction() {
		gin.SetMode(gin.ReleaseMode)
	}

	router := gin.New()
	router.Use(gin.Recovery())
	router.Use(middleware.StructuredLogger(logger))
	router.Use(middleware.CORS(cfg.CORSAllowedOrigins))

	// Global API rate limiter (generous for interactive use, protects against abuse)
	apiLimiter := middleware.NewRateLimiter(30, 60)

	jwtMgr := jwt.NewManager(cfg.JWTAccessSecret, cfg.JWTAccessTTL)
	ticketStore := jwt.NewWSTicketStore(30 * time.Second)
	lkSvc := livekit.NewTokenService(cfg.LiveKitURL, cfg.LiveKitAPIKey, cfg.LiveKitAPISecret)

	// Repositories
	userRepo := user.NewRepository(db)
	authRepo := auth.NewRepository(db)
	mapRepo := mapdata.NewRepository(db)
	spaceRepo := space.NewRepository(db)
	chatRepo := chat.NewRepository(db)

	// Services
	userSvc := user.NewService(userRepo, store)
	authSvc := auth.NewService(authRepo, userRepo, jwtMgr, ticketStore, cfg.JWTRefreshTTL)
	mapSvc := mapdata.NewService(mapRepo, store)
	spaceSvc := space.NewService(spaceRepo, mapRepo, mapSvc)
	chatSvc := chat.NewService(chatRepo, spaceRepo)
	hub := realtime.NewHub(chatSvc, logger)
	spaceSvc.SetRoomNotifier(hub)
	userSvc.SetProfileNotifier(hub)
	mediaSvc := media.NewService(lkSvc, spaceSvc, userRepo)

	// Handlers
	userH := user.NewHandler(userSvc)
	authH := auth.NewHandler(authSvc, cfg.JWTRefreshTTL, cfg.IsProduction())
	mapH := mapdata.NewHandler(mapSvc)
	spaceH := space.NewHandler(spaceSvc)
	chatH := chat.NewHandler(chatSvc)
	mediaH := media.NewHandler(mediaSvc)
	wsH := realtime.NewHandler(hub, ticketStore, userRepo, spaceSvc, cfg.CORSAllowedOrigins, logger)

	// Healthcheck
	router.GET("/health", func(c *gin.Context) {
		response.OK(c, gin.H{"status": "ok", "service": "pixo-backend"})
	})

	// Safe Local Storage static file serving (with path traversal prevention)
	router.GET("/uploads/*filepath", func(c *gin.Context) {
		rel := strings.TrimPrefix(c.Param("filepath"), "/")
		absPath, err := store.ResolveSafePath(rel)
		if err != nil {
			response.Error(c, http.StatusBadRequest, "INVALID_PATH", "invalid file path")
			return
		}
		c.File(absPath)
	})

	// API v1 routes
	v1Public := router.Group("/api/v1")
	v1Public.Use(apiLimiter.Middleware())
	auth.RegisterPublicRoutes(v1Public, authH)

	v1Protected := router.Group("/api/v1")
	v1Protected.Use(apiLimiter.Middleware())
	v1Protected.Use(middleware.RequireAuth(jwtMgr, userRepo.ResolveIDByUUID))
	auth.RegisterProtectedRoutes(v1Protected, authH)
	user.RegisterRoutes(v1Protected, userH)
	mapdata.RegisterRoutes(v1Protected, mapH)
	space.RegisterRoutes(v1Protected, spaceH)
	chat.RegisterRoutes(v1Protected, chatH)
	media.RegisterRoutes(v1Protected, mediaH)

	// WebSocket endpoint (strict single-use ticket authentication)
	realtime.RegisterRoutes(router, wsH)

	// Optional embedded SPA static serving (single-container deployment)
	if cfg.StaticDir != "" {
		if absStaticDir, err := filepath.Abs(cfg.StaticDir); err == nil {
			indexPath := filepath.Join(absStaticDir, "index.html")
			router.NoRoute(func(c *gin.Context) {
				reqPath := c.Request.URL.Path
				if strings.HasPrefix(reqPath, "/api/") || strings.HasPrefix(reqPath, "/ws/") || strings.HasPrefix(reqPath, "/uploads/") {
					response.Error(c, http.StatusNotFound, "NOT_FOUND", "endpoint not found")
					return
				}

				cleaned := filepath.Clean(strings.TrimLeft(reqPath, "/"))
				if cleaned != "." && cleaned != "" && !strings.HasPrefix(cleaned, "..") {
					target := filepath.Join(absStaticDir, cleaned)
					if rel, err := filepath.Rel(absStaticDir, target); err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
						if info, err := os.Stat(target); err == nil && !info.IsDir() {
							if strings.HasPrefix(reqPath, "/assets/sprites/") || strings.HasPrefix(reqPath, "/assets/maps/") {
								c.Header("Cache-Control", "public, max-age=3600")
							} else if strings.HasPrefix(reqPath, "/assets/") {
								c.Header("Cache-Control", "public, max-age=604800, immutable")
							}
							c.File(target)
							return
						}
					}
				}

				c.File(indexPath)
			})
		}
	}

	return &App{
		Router: router,
		Hub:    hub,
	}
}
