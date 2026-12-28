package zentao

import (
	"fmt"
	"strings"
)

// JSON-RPC error codes shared across the sidecar.
const (
	ErrInvalidParams = -32602
	ErrMethodNotFound = -32601
	ErrNoSession     = -32001
	ErrAuth          = -32010
	ErrUpstream      = -32020
	ErrNotSupported  = -32030
	ErrPageAPI       = -32031
)

// APIError is a safe, user-facing error whose message and detail are redacted.
type APIError struct {
	Code    int
	Message string
	Detail  string
	Status  int
}

func (e *APIError) Error() string {
	if e == nil {
		return ""
	}
	if strings.TrimSpace(e.Detail) != "" {
		return fmt.Sprintf("%s (%s)", e.Message, e.Detail)
	}
	return e.Message
}

func NewError(code int, message string) *APIError {
	return &APIError{Code: code, Message: strings.TrimSpace(message)}
}

func NewErrorWithDetail(code int, message, detail string) *APIError {
	return &APIError{
		Code:    code,
		Message: strings.TrimSpace(message),
		Detail:  strings.TrimSpace(detail),
	}
}

// Redact removes known secret values from a string so credentials, tokens, and
// cookies never leak into logs, RPC errors, or MCP outputs.
func Redact(text string, secrets ...string) string {
	out := text
	for _, s := range secrets {
		trimmed := strings.TrimSpace(s)
		if len(trimmed) < 3 {
			continue
		}
		out = strings.ReplaceAll(out, trimmed, "***")
	}
	return out
}

func truncate(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	runes := []rune(s)
	if len(runes) <= maxLen {
		return s
	}
	return string(runes[:maxLen]) + "..."
}
