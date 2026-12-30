package zentao

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	DefaultTimeoutSecs = 15
	MinTimeoutSecs     = 5
	MaxTimeoutSecs     = 120
)

// EndpointConfig holds resolved connection and authentication settings for one
// ZenTao instance. Secret fields must never be logged or serialized to UI.
type EndpointConfig struct {
	BaseURL       string
	Username      string
	Password      string
	APIToken      string
	SessionCookie string
	Timeout       time.Duration
	InsecureTLS   bool
}

// Secrets returns all sensitive strings for redaction.
func (c EndpointConfig) Secrets() []string {
	out := make([]string, 0, 3)
	if c.Password != "" {
		out = append(out, c.Password)
	}
	if c.APIToken != "" {
		out = append(out, c.APIToken)
	}
	if c.SessionCookie != "" {
		out = append(out, c.SessionCookie)
	}
	return out
}

// Fingerprint returns a non-reversible digest identifying this exact connection
// configuration for MCP session pooling without caching credentials in plain map keys.
func (c EndpointConfig) Fingerprint() string {
	h := sha256.New()
	_, _ = fmt.Fprintf(h, "%s|%s|%s|%s|%s|%t|%d",
		c.BaseURL,
		c.Username,
		c.Password,
		c.APIToken,
		c.SessionCookie,
		c.InsecureTLS,
		int(c.Timeout.Seconds()),
	)
	return hex.EncodeToString(h.Sum(nil))
}

// BuildBaseURL normalizes scheme, host (including pasted full URLs), port, and
// context path into a clean base URL without a trailing slash.
func BuildBaseURL(scheme, rawHost string, port int, contextPath string) (string, *APIError) {
	host := strings.TrimSpace(rawHost)
	if host == "" {
		return "", NewError(ErrInvalidParams, "主机地址不能为空")
	}

	normScheme := strings.ToLower(strings.TrimSpace(scheme))
	if normScheme == "" {
		normScheme = "https"
	}

	normPath := strings.TrimSpace(contextPath)

	// Allow users to paste a full URL into the Host field.
	if strings.Contains(host, "://") {
		parsed, err := url.Parse(host)
		if err != nil || parsed.Host == "" {
			return "", NewError(ErrInvalidParams, "禅道 URL 格式无效")
		}
		if parsed.Scheme != "http" && parsed.Scheme != "https" {
			return "", NewError(ErrInvalidParams, "仅支持 http 或 https 协议")
		}
		normScheme = parsed.Scheme
		host = parsed.Hostname()
		if p := parsed.Port(); p != "" {
			if n, err := strconv.Atoi(p); err == nil && n > 0 && n <= 65535 {
				port = n
			}
		} else if normScheme == "https" {
			port = 443
		} else {
			port = 80
		}
		if parsedPath := strings.TrimSpace(parsed.Path); parsedPath != "" && parsedPath != "/" {
			// Strip common entry suffixes if user pasted a page URL.
			parsedPath = stripZenTaoSuffix(parsedPath)
			if parsedPath != "" && (normPath == "" || normPath == "/") {
				normPath = parsedPath
			}
		}
	} else {
		// Strip accidental trailing slash or host:port.
		host = strings.TrimRight(host, "/")
		if h, p, err := net.SplitHostPort(host); err == nil && h != "" {
			host = h
			if n, err := strconv.Atoi(p); err == nil && n > 0 && n <= 65535 {
				port = n
			}
		}
	}

	if normScheme != "http" && normScheme != "https" {
		return "", NewError(ErrInvalidParams, "仅支持 http 或 https 协议")
	}
	if port <= 0 || port > 65535 {
		if normScheme == "https" {
			port = 443
		} else {
			port = 80
		}
	}

	normPath = normalizeContextPath(normPath)
	hostPort := host
	if (normScheme == "http" && port != 80) || (normScheme == "https" && port != 443) {
		hostPort = net.JoinHostPort(host, strconv.Itoa(port))
	} else if strings.Contains(host, ":") && !strings.HasPrefix(host, "[") {
		hostPort = "[" + host + "]"
	}

	return normScheme + "://" + hostPort + normPath, nil
}

func normalizeContextPath(p string) string {
	p = strings.TrimSpace(p)
	if p == "" || p == "/" {
		return ""
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	p = strings.TrimRight(p, "/")
	return p
}

func stripZenTaoSuffix(p string) string {
	for _, suffix := range []string{"/index.php", "/api.php/v1", "/api.php"} {
		if idx := strings.Index(p, suffix); idx >= 0 {
			return strings.TrimRight(p[:idx], "/")
		}
	}
	return strings.TrimRight(p, "/")
}

// ClampTimeout enforces safe HTTP timeout bounds.
func ClampTimeout(secs int) time.Duration {
	if secs <= 0 {
		secs = DefaultTimeoutSecs
	}
	if secs < MinTimeoutSecs {
		secs = MinTimeoutSecs
	}
	if secs > MaxTimeoutSecs {
		secs = MaxTimeoutSecs
	}
	return time.Duration(secs) * time.Second
}

// ContextPathLabel formats a normalized context path for display/form fill.
func ContextPathLabel(baseURL string) string {
	parsed, err := url.Parse(baseURL)
	if err != nil {
		return "/"
	}
	if parsed.Path == "" {
		return "/"
	}
	return parsed.Path
}
