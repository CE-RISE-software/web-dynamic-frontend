import { createWebHistory, createRouter } from "vue-router";
import { isAuthenticated, keycloakLogin } from "./helpers/useKeycloak";

const Login = () => import("./views/login/login.vue");
const SimpleProduct = () => import("./views/simpleproduct/simple.vue");
const Products = () => import("./views/products/products.vue");

const routes = [
  { path: "/", component: Login, name: "Login" },
  { path: "/simpleproduct", component: SimpleProduct, name: "SimpleProduct" },
  { path: "/products", component: Products, name: "Products", meta: { requiresAuth: true } }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

router.beforeEach((to, from, next) => {
  if (to.meta.requiresAuth) {
    if (!isAuthenticated.value) {
      keycloakLogin(window.location.origin + to.path);
      next(false);
    } else {
      next();
    }
  } else if (to.name === "Login" && isAuthenticated.value) {
    next({ name: "Products" });
  } else {
    next();
  }
});

export default router;
