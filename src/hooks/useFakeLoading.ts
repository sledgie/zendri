import { useEffect, useState } from "react";

/** Simulates a short loading state whenever `key` changes. */
export function useFakeLoading(key: unknown, ms = 320) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => setLoading(false), ms);
    return () => clearTimeout(t);
  }, [key, ms]);
  return loading;
}
