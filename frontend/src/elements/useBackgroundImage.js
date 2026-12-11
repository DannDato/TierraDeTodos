import { useEffect, useState } from "react";
import api from "../api/axios";

export default function useBackgroundImage({ backgroundImage, fallback }) {
  const [published, setPublished] = useState(null);
  const [failedImage, setFailedImage] = useState(null);
  const preferred = backgroundImage || published;
  const image = preferred && preferred !== failedImage ? preferred : fallback;

  useEffect(() => {
    if (backgroundImage) return;
    const controller = new AbortController();
    api.get("/launcher/game-versions/background", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted || typeof data?.backgroundUrl !== "string") return;
        const url = new URL(data.backgroundUrl);
        if (url.protocol === "https:" && !url.username && !url.password) setPublished(url.href);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [backgroundImage]);

  return { image, handleError: () => setFailedImage(image) };
}
