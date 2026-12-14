package middleware

import (
	"log/slog"
	"time"

	"github.com/gin-gonic/gin"
)

func StructuredLogger(logger *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		path := c.Request.URL.Path
		query := c.Request.URL.RawQuery

		c.Next()

		latency := time.Since(start)
		status := c.Writer.Status()

		attrs := []any{
			slog.String("method", c.Request.Method),
			slog.String("path", path),
			slog.Int("status", status),
			slog.Duration("latency", latency),
			slog.String("ip", c.ClientIP()),
		}
		if query != "" {
			attrs = append(attrs, slog.String("query", query))
		}
		if uid := MustUserUUID(c); uid != "" {
			attrs = append(attrs, slog.String("user_uuid", uid))
		}

		if status >= 500 {
			logger.Error("http_request", attrs...)
		} else if status >= 400 {
			logger.Warn("http_request", attrs...)
		} else {
			logger.Info("http_request", attrs...)
		}
	}
}
