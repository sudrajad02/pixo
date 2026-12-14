package config

import (
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

type Config struct {
	AppEnv             string
	Port               string
	DatabaseURL        string
	JWTAccessSecret    string
	JWTRefreshSecret   string
	JWTAccessTTL       time.Duration
	JWTRefreshTTL      time.Duration
	CORSAllowedOrigins []string
	UploadDir          string
	StaticDir          string
	LiveKitURL         string
	LiveKitAPIKey      string
	LiveKitAPISecret   string
}

func Load() Config {
	_ = godotenv.Load()

	accessMin := getEnvInt("JWT_ACCESS_TTL_MIN", 15)
	refreshDays := getEnvInt("JWT_REFRESH_TTL_DAYS", 7)

	originsRaw := getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		trimmed := strings.TrimSpace(o)
		if trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	return Config{
		AppEnv:             getEnv("APP_ENV", "development"),
		Port:               getEnv("BACKEND_PORT", "8080"),
		DatabaseURL:        getEnv("DATABASE_URL", "postgres://postgres:postgres@localhost:5432/pixo?sslmode=disable"),
		JWTAccessSecret:    getEnv("JWT_ACCESS_SECRET", "pixo-dev-access-secret-please-change-min-32-chars"),
		JWTRefreshSecret:   getEnv("JWT_REFRESH_SECRET", "pixo-dev-refresh-secret-please-change-min-32-chars"),
		JWTAccessTTL:       time.Duration(accessMin) * time.Minute,
		JWTRefreshTTL:      time.Duration(refreshDays) * 24 * time.Hour,
		CORSAllowedOrigins: origins,
		UploadDir:          getEnv("UPLOAD_DIR", "./uploads"),
		StaticDir:          strings.TrimSpace(os.Getenv("STATIC_DIR")),
		LiveKitURL:         strings.TrimSpace(os.Getenv("LIVEKIT_URL")),
		LiveKitAPIKey:      strings.TrimSpace(os.Getenv("LIVEKIT_API_KEY")),
		LiveKitAPISecret:   strings.TrimSpace(os.Getenv("LIVEKIT_API_SECRET")),
	}
}

func (c Config) IsProduction() bool {
	return strings.EqualFold(c.AppEnv, "production")
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed > 0 {
			return parsed
		}
	}
	return fallback
}
