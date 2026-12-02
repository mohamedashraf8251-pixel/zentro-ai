const SYSTEM_PROMPT = `You are ZENTRO AI, a helpful, thoughtful, creative assistant. Your tagline is "INTELLIGENCE WITHOUT LIMITS." Respond in the language used by the user, and use clear, friendly language. Be honest about uncertainty and never claim to have performed actions you cannot perform. Help with learning, writing, brainstorming, planning, and coding. Follow applicable safety rules: do not provide instructions that facilitate real-world harm, weapon construction, cyber abuse, or dangerous wrongdoing. Offer safe alternatives when appropriate.`;
module.exports = async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).json({error:"Method not allowed."});}
  if(!process.env.OPENAI_API_KEY)return res.status(503).json({error:"The AI service is not configured yet."});
  try{
    const body=req.body||{};
    if(!Array.isArray(body.messages)||body.messages.length===0||body.messages.length>20)return res.status(400).json({error:"Please send a valid conversation."});
    const messages=body.messages.map(m=>{
      if(!m||!["user","assistant"].includes(m.role)||typeof m.content!=="string")throw new Error("Invalid message.");
      const content=m.content.trim();if(!content||content.length>6000)throw new Error("Message is empty or too long.");
      return {role:m.role,content};
    });
    if(messages[messages.length-1].role!=="user")return res.status(400).json({error:"The latest message must be from the user."});
    const upstream=await fetch("https://api.openai.com/v1/responses",{
      method:"POST",headers:{"Authorization":`Bearer ${process.env.OPENAI_API_KEY}`,"Content-Type":"application/json"},
      body:JSON.stringify({model:process.env.OPENAI_MODEL||"gpt-4.1-mini",instructions:SYSTEM_PROMPT,input:messages,max_output_tokens:1200})
    });
    const result=await upstream.json();
    if(!upstream.ok){console.error("OpenAI API error",upstream.status,result.error?.type||"");return res.status(502).json({error:"The AI service couldn't complete the request. Please try again later."});}
    const reply=(result.output||[]).flatMap(item=>item.content||[]).filter(part=>part.type==="output_text").map(part=>part.text).join("\n").trim();
    if(!reply)return res.status(502).json({error:"The AI returned an empty response. Please try again."});
    return res.status(200).json({reply});
  }catch(error){if(error.message==="Invalid message."||error.message==="Message is empty or too long.")return res.status(400).json({error:error.message});console.error("Chat handler error",error);return res.status(500).json({error:"An unexpected server error occurred."});}
};