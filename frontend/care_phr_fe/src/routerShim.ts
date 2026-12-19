import { useEffect, useState } from "react";

export function useLocation() {
  const [hash, setHash] = useState(() => window.location.hash.replace(/^#/, ""));
  useEffect(() => {
    const onHash = () => setHash(window.location.hash.replace(/^#/, ""));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return { hash, pathname: window.location.pathname, search: window.location.search };
}

export function useNavigate() {
  return ({ to }: { to: string }) => {
    if (to.startsWith("#")) {
      window.location.hash = to;
      return;
    }
    const careHost = window.location.origin.replace(/^https:\/\/patient\./, "https://");
    window.open(`${careHost}${to}`, "_blank", "noopener");
  };
}
