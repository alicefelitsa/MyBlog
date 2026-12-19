package controllers

import "testing"

func TestSiteOrigin(t *testing.T) {
	for raw, want := range map[string]string{
		"": "", "  Blog.Example.com/ ": "https://blog.example.com", "http://localhost:8080/": "http://localhost:8080",
		"http://[::1]:8080": "http://[::1]:8080", "例子.测试": "https://xn--fsqu00a.xn--0zwm56d",
	} {
		if got, ok := siteOrigin(raw); !ok || got != want {
			t.Errorf("%q: got %q, %v", raw, got, ok)
		}
	}
	for _, raw := range []string{"ftp://example.com", "https://", "https://user@example.org", "example.com/post", "example.org?query", "example.org#abc", "example.org:65536", "a..com", "bad host", "javascript:alert(1)"} {
		if _, ok := siteOrigin(raw); ok {
			t.Errorf("accepted %q", raw)
		}
	}
}
