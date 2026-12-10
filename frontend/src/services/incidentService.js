import { apiRequest } from "./api";

export const getIncidents = async (token, { scope = "my", page = 1, limit = 20, search = "", status = "All" } = {}) => {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search) params.set("search", search);
  if (status !== "All") params.set("status", status);
  const path = scope === "all" ? `/incidents?${params}` : `/incidents/my?${params}`;
  const data = await apiRequest(path, { token });
  return data.incidents || [];
};
