import type { QueryClient } from "@tanstack/react-query";
import { ADMIN_OPS_QUERY_ROOTS } from "@/lib/adminOpsApi";

export function invalidateAdminOpsQueries(queryClient: QueryClient) {
  for (const key of ADMIN_OPS_QUERY_ROOTS) {
    void queryClient.invalidateQueries({ queryKey: [...key] });
  }
  void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
  void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
}
