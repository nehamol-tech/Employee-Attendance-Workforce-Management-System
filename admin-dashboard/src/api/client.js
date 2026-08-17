import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ||"http://192.168.1.21:5000/api" 

const apiClient = axios.create({
  baseURL: API_BASE_URL,
});

// Uploaded photos (selfies, odometer, bills) are served from /uploads at the
// server root, not under /api -- this turns a root-relative photoUrl like
// "/uploads/selfies/x.jpg" into an absolute URL against the same backend.
export function assetUrl(path) {
  if (!path) return null;
  const origin = API_BASE_URL.replace(/\/api\/?$/, "");
  return `${origin}${path}`;
}

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem("adminToken");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// A 401 means the token is missing/expired/invalid -- bounce back to login
// rather than let every screen individually handle that case.
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("adminToken");
      localStorage.removeItem("adminProfile");
      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
