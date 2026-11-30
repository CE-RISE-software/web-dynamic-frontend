import { ref } from "vue";
import { keycloak, keycloakInit, keycloakLogin as _keycloakLogin, keycloakLogout as _keycloakLogout } from "./keycloak";

// Reactive refs that Vue can track
const isAuthenticated = ref(false);
const username = ref(null);
const authError = ref(null);

// True if the URL contains Keycloak's callback params
const isKeycloakCallback = () => {
  const params = new URLSearchParams(window.location.search);
  return params.has("session_state") || params.has("code");
};

// Called once from main.js
const initKeycloak = async (onLoad = "check-sso") => {
  try {
    await keycloakInit(onLoad);
  } catch (e) {
    if (isKeycloakCallback()) {
      authError.value = "Authentication failed — Keycloak configuration error (CORS). Contact your administrator.";
    }
  }

  isAuthenticated.value = keycloak.authenticated ?? false;
  username.value = keycloak.tokenParsed?.preferred_username ?? null;

  // After init, check if there's a stored redirect destination and navigate there
  if (isAuthenticated.value) {
    const intendedPath = sessionStorage.getItem("redirectAfterLogin");
    if (intendedPath) {
      sessionStorage.removeItem("redirectAfterLogin");
      // Use replaceState so the code/session_state params are gone before router fires
      window.history.replaceState({}, "", intendedPath);
    }
  } else if (isKeycloakCallback()) {
    // Returned from Keycloak but still not authenticated — something went wrong
    authError.value = "Login failed — could not complete authentication. Please try again.";
  }

  keycloak.onAuthSuccess = () => {
    isAuthenticated.value = true;
    authError.value = null;
    username.value = keycloak.tokenParsed?.preferred_username ?? null;
  };

  keycloak.onAuthLogout = () => {
    isAuthenticated.value = false;
    username.value = null;
  };

  keycloak.onAuthRefreshSuccess = () => {
    isAuthenticated.value = keycloak.authenticated ?? false;
    username.value = keycloak.tokenParsed?.preferred_username ?? null;
  };

  keycloak.onTokenExpired = () => {
    keycloak.updateToken(30).catch(() => {
      isAuthenticated.value = false;
      username.value = null;
    });
  };
};

// Always redirects back to root (/) after login to avoid callback code landing on protected pages
const keycloakLogin = (intendedPath) => {
  if (authError.value) return; // don't loop if auth is broken
  // Store the intended destination so we can navigate there after init
  if (intendedPath && intendedPath !== window.location.origin + "/") {
    const path = intendedPath.startsWith(window.location.origin)
      ? intendedPath.slice(window.location.origin.length)
      : intendedPath;
    sessionStorage.setItem("redirectAfterLogin", path || "/");
  }
  _keycloakLogin(window.location.origin + "/");
};

// Always redirects to root (/) after logout so user lands on the login page, not a protected route
const keycloakLogout = () => {
  _keycloakLogout({ redirectUri: window.location.origin + "/" });
};

export { isAuthenticated, username, authError, initKeycloak, keycloakLogin, keycloakLogout, keycloak };
