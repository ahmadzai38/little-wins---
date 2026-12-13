export async function readBoundedMultipart(request: Request, limit: number) {
  const contentType = request.headers.get("content-type");
  if (!request.body || !contentType?.toLowerCase().startsWith("multipart/form-data;")) {
    return { kind: "invalid" } as const;
  }

  let bytes = 0;
  const body = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > limit) throw new Error("Multipart request too large");
      controller.enqueue(chunk);
    },
  }));

  try {
    const form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
    return { kind: "ok", form } as const;
  } catch {
    return { kind: bytes > limit ? "too-large" : "invalid" } as const;
  }
}
