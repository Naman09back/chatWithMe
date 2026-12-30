export async function api(path, body) {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed");
  return data;
}
export const emojis = ["👍", "🔥", "💜", "👋", "😂", "🎉", "🙌", "❤️"];
export const dm = (a, b) => "dm:" + [a, b].sort().join(":");
export function combine(...groups) {
  return [...new Map(groups.flat().map((x) => [x._id, x])).values()].sort(
    (a, b) => a.time.localeCompare(b.time) || a._id.localeCompare(b._id),
  );
}
export async function upload(scope, file) {
  const { name, type, size } = file;
  if (!size || size > 10485760)
    throw Error("Choose a non-empty file up to 10 MB.");
  const target = await api("files", { ...scope, name, type, size });
  const res = await fetch(target.url, {
    method: "PUT",
    headers: target.headers,
    body: file,
  });
  if (!res.ok) throw Error("Upload failed. Please retry.");
  return target.id;
}
