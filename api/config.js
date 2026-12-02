module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";
  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).json({ error: "Add SUPABASE_URL and SUPABASE_ANON_KEY to Vercel Environment Variables, then redeploy." });
  }
  return res.status(200).json({ supabaseUrl, supabaseAnonKey });
};
