package routers

import (
	"net/http/httptest"
	"strings"
	"testing"

	"folio/config"
)

func TestAdminRoutesRequireLogin(t *testing.T) {
	r := New(nil, config.Config{})
	count := 0
	for _, route := range r.Routes() {
		if !strings.HasPrefix(route.Path, "/api/admin/") {
			continue
		}
		count++
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(route.Method, route.Path, nil))
		if w.Code != 401 {
			t.Errorf("%s %s: got %d, want 401", route.Method, route.Path, w.Code)
		}
	}
	if count == 0 {
		t.Fatal("no admin routes registered")
	}
}
