import { reactive } from "vue";
import { keycloak } from "../helpers/useKeycloak";

export function useFetcher() {
  const status = reactive({
    type: null, // 'loading' | 'success' | 'error'
    message: null,
    silent: false
  });

  const authHeaders = () =>
    keycloak.token ? { Authorization: `Bearer ${keycloak.token}` } : {};

  const handleResponse = async (response, isGet = false, silent = false) => {
    if (!response.ok) {
      let error = { title: "Unknown error", message: "An error occurred." };
      try {
        const errJson = await response.json();
        error = {
          title: errJson.title || "Error",
          message: errJson.detail || errJson.message || errJson.error || JSON.stringify(errJson)
        };
        console.error("API Error:", errJson); // Log full error
      } catch (e) {
        console.error("API Error (non-JSON):", e, response);
      }
      if (!silent) {
        status.type = "error";
        status.message = error.message;
        status.silent = false;
      }
      return null;
    }
    // Check if response has content
    const contentType = response.headers.get("content-type");
    const setSuccess = () => {
      if (!silent) {
        if (!isGet) {
          status.type = "success";
          status.message = "Success";
          status.silent = false;
        } else {
          status.type = null;
          status.message = null;
          status.silent = true;
        }
      }
    };
    if (contentType && contentType.includes("application/json")) {
      const text = await response.text();
      if (text.length === 0) {
        setSuccess();
        return {};
      }
      setSuccess();
      return JSON.parse(text);
    } else {
      setSuccess();
      return {};
    }
  };

  const get = async (url, headers = {}, silent = false) => {
    if (!silent) {
      status.type = "loading";
      status.message = "Loading...";
      status.silent = false;
    }
    try {
      const response = await fetch(url, { headers: { ...authHeaders(), ...headers } });
      return await handleResponse(response, true, silent);
    } catch (e) {
      if (!silent) {
        status.type = "error";
        status.message = e.message || "Network error";
        status.silent = false;
      }
      console.error("Network Error:", e);
      return null;
    }
  };

  const post = async (url, body, headers = {}, silent = false) => {
    if (!silent) {
      status.type = "loading";
      status.message = "Processing...";
      status.silent = false;
    }
    try {
      headers = { "Content-Type": "application/json", ...authHeaders(), ...headers };
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body)
      });
      return await handleResponse(response, false, silent);
    } catch (e) {
      if (!silent) {
        status.type = "error";
        status.message = e.message || "Network error";
        status.silent = false;
      }
      console.error("Network Error:", e);
      return null;
    }
  };

  // Same shape as post(), for partial updates and removals.
  const send = (method) => async (url, body, headers = {}, silent = false) => {
    if (!silent) {
      status.type = "loading";
      status.message = method === "DELETE" ? "Deleting..." : "Saving...";
      status.silent = false;
    }
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", ...authHeaders(), ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      return await handleResponse(response, false, silent);
    } catch (e) {
      if (!silent) {
        status.type = "error";
        status.message = e.message || "Network error";
        status.silent = false;
      }
      console.error("Network Error:", e);
      return null;
    }
  };

  const patch = send("PATCH");
  const del = send("DELETE");

  const download = async (url, filename, headers = {}, silent = false) => {
    if (!silent) {
      status.type = "loading";
      status.message = "Downloading...";
      status.silent = false;
    }
    try {
      const response = await fetch(url, { headers: { ...authHeaders(), ...headers } });
      if (!response.ok) {
        if (!silent) {
          status.type = "error";
          status.message = "Download failed";
          status.silent = false;
        }
        return;
      }
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = window.URL.createObjectURL(blob);
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(link.href);
      if (!silent) {
        status.type = "success";
        status.message = "Download complete";
        status.silent = false;
      }
    } catch (e) {
      if (!silent) {
        status.type = "error";
        status.message = e.message || "Network error";
        status.silent = false;
      }
      console.error("Download Error:", e);
    }
  };

  const upload = async (url, formData, headers = {}, silent = false) => {
    if (!silent) {
      status.type = "loading";
      status.message = "Uploading...";
      status.silent = false;
    }
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { ...authHeaders(), ...headers },
        body: formData
      });
      return await handleResponse(response, false, silent);
    } catch (e) {
      if (!silent) {
        status.type = "error";
        status.message = e.message || "Network error";
        status.silent = false;
      }
      console.error("Network Error:", e);
      return null;
    }
  };

  return { status, get, post, patch, del, download, upload };
}
