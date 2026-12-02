async function requireSupabaseUser(req, res) {
  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!projectUrl || !anonKey) {
    res.status(503).json({ error: "Authentication is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel." });
    return null;
  }
  if (!token || token.length > 8192) {
    res.status(401).json({ error: "Please sign in to use ZENTRO AI." });
    return null;
  }
  try {
    const response = await fetch(projectUrl.replace(/\/$/, "") + "/auth/v1/user", {
      headers: { apikey: anonKey, Authorization: "Bearer " + token }
    });
    if (!response.ok) {
      res.status(401).json({ error: "Your session is invalid or expired. Please sign in again." });
      return null;
    }
    return await response.json();
  } catch (error) {
    res.status(503).json({ error: "Could not verify your account right now. Please try again." });
    return null;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const authenticatedUser = await requireSupabaseUser(req, res);\n  if (!authenticatedUser) return;\n\n  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!accountId || !apiToken || !geminiKey) {
    return res.status(503).json({
      error: "Image generation needs CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, and GEMINI_API_KEY in Vercel. Add any missing variables, then redeploy."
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

    // Convert the user's request into a precise visual prompt without changing its intent.
    const promptResponse = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": geminiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are an exact image-prompt translator. Convert the user's request into one concise, detailed English prompt for an image model. Preserve the user's exact subject, requested number of objects or people, actions, setting, composition, camera angle, colors, style, and any requested visible text. Do not invent, add, remove, replace, or reinterpret subjects or details. Do not add decorative elements, extra people, logos, captions, or background objects unless explicitly requested. Translate any requested text faithfully and put the exact text in quotation marks. If the request is already in English, clarify it without changing its meaning. Output only the final image prompt, with no explanation."
            }]
          },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 500 }
        })
      }
    );

    const promptResult = await promptResponse.json().catch(() => ({}));
    if (!promptResponse.ok) {
      console.error("Gemini image-prompt error", promptResponse.status, promptResult.error?.message || "Unknown error");
      return res.status(502).json({
        error: "ZENTRO couldn't understand and prepare the image description. Check the Gemini API key and usage limits, then try again."
      });
    }

    const refinedPrompt = (promptResult.candidates?.[0]?.content?.parts || [])
      .filter(part => typeof part.text === "string")
      .map(part => part.text.trim())
      .join("\n")
      .trim();

    if (!refinedPrompt || refinedPrompt.length > 4000) {
      return res.status(502).json({ error: "ZENTRO couldn't prepare a clear image description. Please make your request more specific." });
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
      body: JSON.stringify({
        prompt: refinedPrompt + "\nFollow the described subject and composition exactly. Do not include anything not requested.",
        steps: 4
      })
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
