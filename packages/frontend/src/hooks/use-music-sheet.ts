import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import type { MusicContents, MusicSheet } from "@/lib/types";

interface UseMusicSheetResult {
  sheet: MusicSheet | null;
  contents: MusicContents;
  loading: boolean;
  notFound: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

/**
 * Loads a sheet by its public uuid (or a legacy numeric ID, which the backend
 * only resolves for old sheets - pages then redirect to the uuid URL).
 */
export function useMusicSheet(key: string): UseMusicSheetResult {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState<MusicSheet | null>(null);
  const [contents, setContents] = useState<MusicContents>({
    allVoices: "",
    voices: [],
  });
  const [error, setError] = useState<Error | null>(null);
  const [notFound, setNotFound] = useState(false);

  const fetchSheet = async () => {
    try {
      setLoading(true);
      setError(null);
      setNotFound(false);
      const data: MusicSheet = await api.get(`/music/${key}`);
      setSheet(data);
      const parsedContents: MusicContents = JSON.parse(data.contents);
      setContents(parsedContents);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
        return;
      }
      const error = err instanceof Error ? err : new Error("Failed to load music sheet");
      setError(error);
      console.error("Error fetching music sheet:", error);
      alert(error.message);
      router.push("/");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSheet();
  }, [key]);

  return {
    sheet,
    contents,
    loading,
    notFound,
    error,
    refetch: fetchSheet,
  };
}
