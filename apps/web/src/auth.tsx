import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import type { Me } from "./types";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api.get<Me>("/auth/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: Infinity,
    retry: false,
  });
}

export const homeFor = (role: Me["role"]) =>
  role === "ADMIN" ? "/admin" : role === "TEACHER" ? "/teacher/assignments" : role === "PARENT" ? "/parent" : "/student";
