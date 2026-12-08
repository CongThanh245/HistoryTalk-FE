import {
  QueryClient,
  defaultShouldDehydrateQuery,
  isServer,
} from "@tanstack/react-query";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 5, // 5 phút
        gcTime: 1000 * 60 * 10, // 10 phút
        refetchOnWindowFocus: false, // ← tắt global
        // Opening a page refetches only data that is stale: older than staleTime, or invalidated by a change made
        // elsewhere (cancel on a detail page, delete, publish…). With `false`, such a list came back from the cache
        // unchanged until a full reload (a cancelled assignment still showed as "Đang giao").
        refetchOnMount: true,
        refetchOnReconnect: false, // ← tắt global
        retry: 1, // ← retry 1 lần nếu fail
      },
      dehydrate: {
        // include pending queries in dehydration
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined = undefined;

export function getQueryClient() {
  if (isServer) {
    // Server: always make a new query client
    return makeQueryClient();
  } else {
    // Browser: make a new query client if we don't already have one
    // This is very important, so we don't re-make a new client if React
    // suspends during the initial render. This may not be needed if we
    // have a suspense boundary BELOW the creation of the query client
    if (!browserQueryClient) browserQueryClient = makeQueryClient();
    return browserQueryClient;
  }
}
