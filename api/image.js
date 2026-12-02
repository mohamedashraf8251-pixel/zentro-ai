module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    return res.status(503).json({
      error: "Image generation is not configured yet. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Vercel, then redeploy."
    });
  }

  try {
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
    if (!prompt) {
      return res.status(400).json({ error: "Please describe the image you want to create." });
    }
    if (prompt.length > 2048) {
      return res.status(400).json({ error: "Image description is too long. Keep it under 2048 characters." });
    }

    const endpoint =
      "https://api.cloudflare.com/client/v4/accounts/" +
      encodeURIComponent(accountId) +
      "/ai/run/@cf/black-forest-labs/flux-1-schnell";

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + apiToken,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ prompt, steps: 4 })
    });

    const result = await upstream.json().catch(() => ({}));

    if (!upstream.ok || result.success === false) {
      console.error("Cloudflare image API error", upstream.status, result.errors || result.messages || "Unknown error");
      const message =
        upstream.status === 401 || upstream.status === 403
          ? "Cloudflare rejected the API token. Check CLOUDFLARE_API_TOKEN and its permissions in Vercel."
          : upstream.status === 429
            ? "The image service rate limit or available usage has been reached. Please try again later."
            : "The image service couldn't create this image. Please try a different description.";
      return res.status(502).json({ error: message });
    }

    const imageBase64 = result.result?.image;
    if (
      typeof imageBase64 !== "string" ||
      imageBase64.length < 100 ||
      imageBase64.length > 12 * 1024 * 1024 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)
    ) {
      console.error("Cloudflare image API returned an invalid image payload.");
      return res.status(502).json({ error: "The image service returned an invalid result. Please try again." });
    }

    return res.status(200).json({
      imageDataUri: "data:image/jpeg;base64," + imageBase64
    });
  } catch (error) {
    console.error("Image generation handler error", error);
    return res.status(500).json({ error: "An unexpected image-generation error occurred." });
  }
};
