import apiClient from "./client";

export async function listLeaves() {
  const { data } = await apiClient.get("/leave");
  return data.leaves;
}

export async function reviewLeave(id, decision, reviewNote) {
  const { data } = await apiClient.post(`/leave/${id}/review`, {
    decision,
    reviewNote: reviewNote || undefined,
  });
  return data.leave;
}
