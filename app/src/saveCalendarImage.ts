import html2canvas from "html2canvas";

export async function saveCalendarImage(element: HTMLElement, title: string) {
  const width = 1200;
  const height = Math.max(1, element.scrollHeight);
  const scale = Math.min(2, 16384 / height, Math.sqrt(16000000 / (width * height)));
  const canvas = await html2canvas(element, {
    backgroundColor: "#ffffff",
    scale,
    useCORS: true,
    logging: false,
    onclone: (_document, calendar) => {
      calendar.style.width = width + "px";
      calendar.querySelector("[data-export-empty]")?.remove();
      const placeholder = calendar.querySelector<HTMLElement>("[data-export-placeholder]");
      if (placeholder) placeholder.style.visibility = "hidden";
    },
  });
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG encoding failed.");
  const url = URL.createObjectURL(blob);
  const download = document.createElement("a");
  download.href = url;
  download.download = (title.trim().replace(/[^\p{L}\p{N} _-]+/gu, "").slice(0, 100) || "Calendar") + ".png";
  download.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
