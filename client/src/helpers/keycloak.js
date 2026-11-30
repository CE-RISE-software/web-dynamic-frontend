import Keycloak from "keycloak-js";

const options = {
  url: import.meta.env.VITE_KEYCLOAK_URL,
  realm: import.meta.env.VITE_KEYCLOAK_REALM,
  clientId: import.meta.env.VITE_KEYCLOAK_CLIENT_ID
};

if (!options.url || !options.realm || !options.clientId) {
  console.error("Keycloak configuration missing");
}

const keycloak = new Keycloak(options);

const keycloakInit = async (onLoad = "check-sso") => {
  try {
    await keycloak.init({
      onLoad,
      checkLoginIframe: false
    });
  } catch (error) {
    console.error(error);
    console.error("Keycloak initialization failed");
  }
};

const keycloakLogout = (options = {}) => {
  keycloak.logout(options);
};

const keycloakLogin = (redirectUri = window.origin) => {
  keycloak.login({ redirectUri });
};

export { keycloak, keycloakInit, keycloakLogin, keycloakLogout };
