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

