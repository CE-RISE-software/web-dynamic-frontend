import { createApp } from "vue";
import "@fontsource/inter";
import "@fontsource-variable/urbanist";
import "./assets/style.css";
import { initKeycloak } from "./helpers/useKeycloak";
import router from "./router";
import App from "./App.vue";
import Tooltip from "vue-follow-tooltip";

const renderApp = async () => {
  const app = createApp(App);

  // TOOLTIP
  app.use(Tooltip, {
    delay: 100,
    center: false,
    offsetX: 0,
    offsetY: 20
  });

  // Initialise Keycloak BEFORE installing the router so the initial
  // navigation guard fires with the correct auth state already set.
  await initKeycloak();

  // ROUTER (installed after auth state is ready)
  app.use(router);

  // Mount the app
  app.mount("#app");
};

renderApp();
