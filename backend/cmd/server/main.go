package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"pixo/backend/internal/config"
	"pixo/backend/internal/modules/mapdata"
	"pixo/backend/internal/platform/database"
	"pixo/backend/internal/platform/storage"
	"pixo/backend/internal/server"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	cfg := config.Load()

	db, err := database.Connect(cfg.DatabaseURL, cfg.IsProduction())
	if err != nil {
		logger.Error("database connection failed", slog.String("error", err.Error()))
		os.Exit(1)
	}

	if err := server.MigrateAll(db); err != nil {
		logger.Error("database migration failed", slog.String("error", err.Error()))
		os.Exit(1)
	}

	ctx := context.Background()
	if err := mapdata.SeedTemplates(ctx, db); err != nil {
		logger.Error("template map seeding failed", slog.String("error", err.Error()))
		os.Exit(1)
	}

	localStore, err := storage.NewLocalStorage(cfg.UploadDir)
	if err != nil {
		logger.Error("local storage initialization failed", slog.String("error", err.Error()))
		os.Exit(1)
	}

	app := server.NewApp(cfg, db, localStore, logger)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           app.Router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		logger.Info("pixo backend listening", slog.String("port", cfg.Port), slog.String("env", cfg.AppEnv))
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server error", slog.String("error", err.Error()))
			os.Exit(1)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	logger.Info("shutting down pixo backend...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	app.Hub.Shutdown(shutdownCtx)
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("http shutdown error", slog.String("error", err.Error()))
	}
	logger.Info("pixo backend stopped cleanly")
}
