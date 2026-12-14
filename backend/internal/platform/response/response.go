package response

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

type ErrorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Details any    `json:"details,omitempty"`
}

type Envelope struct {
	Data  any        `json:"data,omitempty"`
	Error *ErrorBody `json:"error,omitempty"`
}

func OK(c *gin.Context, data any) {
	c.JSON(http.StatusOK, Envelope{Data: data})
}

func Created(c *gin.Context, data any) {
	c.JSON(http.StatusCreated, Envelope{Data: data})
}

func Error(c *gin.Context, status int, code, message string, details ...any) {
	var det any
	if len(details) > 0 {
		det = details[0]
	}
	c.AbortWithStatusJSON(status, Envelope{
		Error: &ErrorBody{
			Code:    code,
			Message: message,
			Details: det,
		},
	})
}
