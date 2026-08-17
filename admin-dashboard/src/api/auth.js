import apiClient from "./client";

export async function forgotPin(email) {
  const { data } = await apiClient.post("/auth/forgot-pin", { email });
  return data;
}

export async function resetPinWithToken(token, newPin) {
  const { data } = await apiClient.post("/auth/reset-pin", { token, newPin });
  return data;
}
