import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import multer from "multer";
import path from "node:path";
import { z } from "zod";
import { levels, productDataset } from "./data";
import {
  completeOrganizerAudit, createParticipant, createSubmission, findAccountByEmail, findAccountById, getLeaderboard,
  getLevelOverrides, getLevelTestCases, getPlatformConfig, getSubmissionArtifact, getSubmissionFreeze, initializeStore,
  listParticipants, listSubmissions, publicParticipant, recordOrganizerAudit, setLevelOverride, setLevelTestCases,
  setLevelUnlocked, setSubmissionFreeze, updateAccountPasswordHash, updateParticipantStatus, updateSubmission
} from "./store";
import { evaluateLevel3Json } from "./evaluation";
import {
  createSession, hashPassword, sessionCookieName,
  sessionDurationSeconds, verifyPassword, verifySession
} from "./auth";

const app = express();
const maxUploadMb = Math.min(Math.max(Number(process.env.MAX_UPLOAD_MB || 10), 1), 25);
if (process.env.TRUST_PROXY_HOPS) {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (Number.isInteger(hops) && hops > 0 && process.env.NODE_ENV === "production") app.set("trust proxy", hops);
}
app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
const allowedOrigins = [
  ...(process.env.CORS_ORIGIN || "http://localhost:3000").split(",").map(v => v.trim()).filter(Boolean),
  ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
  ...(process.env.VERCEL_PROJECT_PRODUCTION_URL ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`] : [])
];
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS"));
  },
  methods: ["GET","POST","PATCH","OPTIONS"],
  allowedHeaders: ["Content-Type"],
  maxAge: 600
}));
app.use(express.json({ limit: "256kb" }));
if (!process.env.VERCEL) {
  app.use(express.static(path.resolve(process.cwd(), "public"), { index: "index.html" }));
}

const generalLimiter = rateLimit({ windowMs: 15*60*1000, limit: 100, standardHeaders: "draft-8", legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
  message: { error: "RATE_LIMITED", message: "Too many requests. Try again later." } });
const submissionLimiter = rateLimit({ windowMs: 60*60*1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
  message: { error: "SUBMISSION_LIMITED", message: "Submission limit reached for this IP. Try again later." } });
const authLimiter = rateLimit({ windowMs: 15*60*1000, limit: 50, standardHeaders: "draft-8", legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
  message: { error: "AUTH_LIMITED", message: "Too many sign-in attempts. Try again later." } });
const organizerLimiter = rateLimit({ windowMs: 15*60*1000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
  message: { error: "ORGANIZER_RATE_LIMITED", message: "Too many organizer requests. Try again later." } });
app.use("/api", generalLimiter);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadMb*1024*1024, files: 1 },
  fileFilter: (_req,file,cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (![".json",".sql",".cpp",".zip",".tar",".gz"].includes(ext)) return cb(new Error("Upload must be a .json, .sql, .cpp, .zip, .tar, or .gz file."));
    cb(null,true);
  }
});
const urlSchema = z.string().url().refine(value => {
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; }
}, "Use an HTTPS URL without embedded credentials.");
async function requireAdmin(req: Request,res: Response,next: NextFunction) {
  const session = requestSession(req);
  if (session?.role !== "ORGANIZER") return res.status(401).json({error:"ADMIN_UNAUTHORIZED",message:"Sign in as an organizer to continue."});
  try {
    const account = await findAccountById(session.sub);
    if (!account || account.role !== "ORGANIZER") {
      clearSessionCookie(res);
      return res.status(403).json({error:"ADMIN_UNAUTHORIZED",message:"This account is not authorized for organizer access."});
    }
    if (account.status !== "active") return res.status(403).json({error:"ORGANIZER_DISABLED",message:"This organizer account is disabled."});
    res.locals.organizer = publicParticipant(account);
    const auditId = await recordOrganizerAudit(account.id, `${req.method} ${req.path}`, "organizer-api", req.ip || null);
    res.once("finish", () => {
      void completeOrganizerAudit(auditId, res.statusCode).catch(error => {
        console.error("Could not record organizer API response status.", error);
      });
    });
    next();
  } catch (error) {
    next(error);
  }
}
function requestSession(req: Request) {
  const cookieHeader = req.headers.cookie || "";
  const cookieName = process.env.NODE_ENV === "production" ? `__Host-${sessionCookieName}` : sessionCookieName;
  const cookie = cookieHeader.split(";").map(value => value.trim()).find(value => value.startsWith(`${cookieName}=`));
  return verifySession(cookie ? decodeURIComponent(cookie.slice(cookieName.length + 1)) : undefined);
}
function setSessionCookie(res: Response, value: string) {
  const secure = process.env.NODE_ENV === "production";
  res.cookie(secure ? `__Host-${sessionCookieName}` : sessionCookieName, value, {
    httpOnly: true, sameSite: "strict", secure,
    path: "/", maxAge: sessionDurationSeconds * 1000
  });
}
function clearSessionCookie(res: Response) {
  const secure = process.env.NODE_ENV === "production";
  res.clearCookie(secure ? `__Host-${sessionCookieName}` : sessionCookieName, { httpOnly: true, sameSite: "strict", secure, path: "/" });
}
async function requireParticipant(req: Request,res: Response,next: NextFunction) {
  try {
    const session = requestSession(req);
    if (!session || session.role !== "PARTICIPANT") return res.status(401).json({error:"PARTICIPANT_UNAUTHORIZED",message:"Sign in with a participant account to continue."});
    const account = await findAccountById(session.sub);
    if (!account) {
      clearSessionCookie(res);
      return res.status(401).json({error:"PARTICIPANT_UNAUTHORIZED",message:"Participant account was not found. Please sign in again."});
    }
    if (account.role !== "PARTICIPANT") {
      clearSessionCookie(res);
      return res.status(403).json({error:"PARTICIPANT_UNAUTHORIZED",message:"This account is not authorized for participant access."});
    }
    if (account.status !== "active") return res.status(403).json({error:"PARTICIPANT_LOCKED",message:"Your participant account is locked. Contact an organizer."});
    res.locals.participant = publicParticipant(account);
    next();
  } catch (error) {
    next(error);
  }
}
function removeFile(file?: Express.Multer.File) { file?.buffer.fill(0); }
async function requireSubmissionOpen(_req: Request,res: Response,next: NextFunction) {
  try {
    if ((await getSubmissionFreeze()).frozen) {
      return res.status(423).json({error:"SUBMISSIONS_FROZEN",message:"Submissions are temporarily frozen by the organizers."});
    }
    next();
  } catch (error) {
    next(error);
  }
}

app.post("/api/v1/auth/register",authLimiter,async(req,res,next)=>{
  try {
    const schema=z.object({
      displayName:z.string().trim().min(2).max(60),
      teamName:z.string().trim().min(2).max(50),
      email:z.string().trim().email().max(254),
      password:z.string().min(10).max(128)
    });
    const parsed=schema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"INVALID_REGISTRATION",message:"Enter your name, team, valid email and a password of at least 10 characters."});
    const email=parsed.data.email.toLowerCase();
    if(await findAccountByEmail(email))return res.status(409).json({error:"EMAIL_IN_USE",message:"An account with this email already exists. Sign in instead."});
    const passwordHash=await hashPassword(parsed.data.password);
    const account=await createParticipant({
      email,displayName:parsed.data.displayName,teamName:parsed.data.teamName,
      passwordHash
    });
    setSessionCookie(res,createSession({role:"PARTICIPANT",sub:account.id}));
    res.status(201).json({data:{role:account.role,user:publicParticipant(account)},message:"Participant account created."});
  }catch(e){next(e);}
});
app.post("/api/v1/auth/login",authLimiter,async(req,res,next)=>{
  try {
    const parsed=z.object({
      email:z.string().trim().email().max(254),
      password:z.string().min(1).max(128),
      expectedRole:z.enum(["PARTICIPANT","ORGANIZER"]).optional()
    }).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"INVALID_LOGIN",message:"Enter a valid email address and password."});
    const account=await findAccountByEmail(parsed.data.email.toLowerCase());
    if(!account||!await verifyPassword(parsed.data.password,account.passwordHash,account.passwordSalt)) {
      if (account?.role === "ORGANIZER") {
        await recordOrganizerAudit(account.id, "LOGIN_FAILED", "auth", req.ip || null);
      }
      return res.status(401).json({error:"INVALID_CREDENTIALS",message:"Email or password is incorrect."});
    }
    if(account.status !== "active") {
      if(account.role === "ORGANIZER") await recordOrganizerAudit(account.id, "LOGIN_DISABLED", "auth", req.ip || null);
      return res.status(403).json({error:account.role === "ORGANIZER" ? "ORGANIZER_DISABLED" : "PARTICIPANT_LOCKED",message:"This account is disabled. Contact an organizer."});
    }
    if(parsed.data.expectedRole && parsed.data.expectedRole !== account.role) {
      if(account.role === "ORGANIZER") await recordOrganizerAudit(account.id, "LOGIN_ROLE_MISMATCH", "auth", req.ip || null);
      return res.status(403).json({error:"ROLE_MISMATCH",message:"This account does not have access to the selected workspace."});
    }
    if (!account.passwordHash.startsWith("$argon2id$")) {
      await updateAccountPasswordHash(account.id, await hashPassword(parsed.data.password));
    }
    if (account.role === "ORGANIZER") await recordOrganizerAudit(account.id, "LOGIN", "auth", req.ip || null);
    setSessionCookie(res,createSession({role:account.role,sub:account.id}));
    res.json({data:{role:account.role,user:publicParticipant(account)},message:"Signed in."});
  }catch(e){next(e);}
});
app.get("/api/v1/auth/me",async(req,res,next)=>{
  try {
    const session=requestSession(req);
    if(!session)return res.status(401).json({error:"NOT_AUTHENTICATED",message:"Sign in to continue."});
    const account=await findAccountById(session.sub);
    if(!account){clearSessionCookie(res);return res.status(401).json({error:"NOT_AUTHENTICATED",message:"Participant account was not found."});}
    if(account.role !== session.role){clearSessionCookie(res);return res.status(403).json({error:"ROLE_CHANGED",message:"Account role changed. Please sign in again."});}
    if(account.status !== "active")return res.status(403).json({error:account.role === "ORGANIZER" ? "ORGANIZER_DISABLED" : "PARTICIPANT_LOCKED",message:"This account is disabled. Contact an organizer."});
    res.json({data:{role:account.role,user:publicParticipant(account)}});
  }catch(e){next(e);}
});
app.post("/api/v1/auth/logout",(_req,res)=>{
  clearSessionCookie(res);
  res.json({message:"Signed out."});
});

app.get("/api/v1/health",(_req,res)=>res.json({status:"ok",service:"api-arena",version:"1.0.0",timestamp:new Date().toISOString()}));
app.get("/api/v1/events/current",async(_req,res,next)=>{
  try {
    const controls=await getSubmissionFreeze();
    res.json({
      id:"srm-hackathon-2026",name:"SRM Hackathon · API Arena",tagline:"Build. Analyze. Solve. Compete.",
      format:"Configurable multi-level technical competition",status:controls.frozen?"submissions_frozen":"registration_open",
      submissionsFrozen:controls.frozen,submissionModes:["url","json","sql","code","integrated"]
    });
  }catch(e){next(e);}
});
async function resolveLevels(unlockedLevels: number[]) {
  const overrides = await getLevelOverrides();
  return levels.map(l => {
    const o = overrides[String(l.id)] || {};
    return {
      ...l,
      ...(o.title ? { title: o.title } : {}),
      ...(o.difficulty ? { difficulty: o.difficulty } : {}),
      ...(o.type ? { type: o.type } : {}),
      ...(o.description ? { description: o.description } : {}),
      ...(o.briefing ? { briefing: o.briefing } : {}),
      ...(o.deliverable ? { deliverable: o.deliverable } : {}),
      ...(o.dataset ? { dataset: o.dataset } : {}),
      ...(o.unlockScore !== undefined ? { unlockScore: o.unlockScore } : {}),
      status: (unlockedLevels.includes(l.id) ? "open" : "locked") as "open" | "locked"
    };
  });
}
app.get("/api/v1/levels",async(_req,res,next)=>{
  try { const cfg=await getPlatformConfig(); res.json({data:await resolveLevels(cfg.unlockedLevels)}); } catch(e){next(e);}
});
app.get("/api/v1/levels/:id",async(req,res,next)=>{
  try {
    const cfg=await getPlatformConfig();
    const resolved=await resolveLevels(cfg.unlockedLevels);
    const level=resolved.find(x=>x.id===Number(req.params.id));
    if(!level) return res.status(404).json({error:"LEVEL_NOT_FOUND"});
    res.json({data:level});
  } catch(e){next(e);}
});
app.get("/api/v1/datasets/products.json",(_req,res)=>{res.setHeader("Content-Disposition",'attachment; filename="products.json"');res.json(productDataset);});
app.get("/api/v1/leaderboard",async(_req,res,next)=>{
  try {
    const data=await getLeaderboard();
    res.json({data,note:"Rankings are calculated from evaluated submissions."});
  } catch(e){next(e);}
});
app.get("/api/v1/submissions",requireParticipant,async(_req,res,next)=>{
  try {
    const participant=res.locals.participant as { id:string };
    const rows=await listSubmissions();
    const visible=rows.filter(row=>row.ownerId===participant.id);
    res.json({data:visible.map(({storedFileName,adminNote,evaluation,...safe})=>({
      ...safe,
      evaluation: safe.status === "evaluated" ? evaluation : { passed: false, method: evaluation?.method ?? "intake-only", summary: safe.status === "rejected" ? "Submission rejected." : "Pending organizer review." }
    }))});
  } catch(e){next(e);}
});

app.use("/api/v1/admin", organizerLimiter);

// Participant submissions: API URL intake, JSON deterministic evaluation, SQL/code artifact intake.
app.post("/api/v1/submissions",requireParticipant,requireSubmissionOpen,submissionLimiter,upload.single("artifact"),async(req,res,next)=>{
  const file=req.file;
  try {
    const participant=res.locals.participant as { id:string; teamName:string };
    const teamName=participant.teamName;
    const levelId=Number(req.body.levelId);
    const modeSchema=z.enum(["url","json","sql","code","integrated"]);
    const parsedMode=modeSchema.safeParse(req.body.mode);
    if(teamName.length<2||teamName.length>50){await removeFile(file);return res.status(400).json({error:"INVALID_TEAM",message:"Team name must be 2–50 characters."});}
    const cfg=await getPlatformConfig();
    const resolvedLevels=await resolveLevels(cfg.unlockedLevels);
    const level=resolvedLevels.find(x=>x.id===levelId);
    if(!level){await removeFile(file);return res.status(400).json({error:"INVALID_LEVEL",message:"Choose a valid level."});}
    if(!cfg.unlockedLevels.includes(levelId)){await removeFile(file);return res.status(409).json({error:"LEVEL_LOCKED",message:"This level is not unlocked yet."});}
    if(!parsedMode.success){await removeFile(file);return res.status(400).json({error:"INVALID_MODE",message:"Unsupported submission type."});}
    const mode=parsedMode.data;
    const typeToMode: Record<string,string> = {api:"url",sql:"sql",json:"json",code:"code",integrated:"integrated"};
    const expectedMode=typeToMode[level.type] ?? "url";
    if(mode !== expectedMode) {await removeFile(file);return res.status(400).json({error:"MODE_LEVEL_MISMATCH",message:`Level ${levelId} requires ${expectedMode} submission.`});}
    if(mode==="url") {
      const parsed=urlSchema.safeParse(req.body.targetUrl);
      if(!parsed.success){await removeFile(file);return res.status(400).json({error:"INVALID_URL",message:"Provide a valid HTTPS URL without credentials."});}
      const record=await createSubmission({ownerId:participant.id,teamName,levelId,mode:"url",targetUrl:parsed.data,status:"needs_review",evaluation:{passed:false,method:"intake-only",summary:"API URL recorded. Automated outbound URL evaluation is disabled until a hardened SSRF-safe egress runner is configured."}});
      return res.status(201).json({data:record,message:"API URL received. It is queued for organizer review; the platform has not contacted the URL."});
    }
    if(!file){return res.status(400).json({error:"ARTIFACT_REQUIRED",message:"Upload a file for this submission type."});}
    const ext=path.extname(file.originalname).toLowerCase();
    const allowed:Record<string,string[]>={json:[".json"],sql:[".sql"],code:[".cpp",".zip",".tar",".gz"],integrated:[".json",".zip",".tar",".gz"]};
    if(!allowed[mode]?.includes(ext)){await removeFile(file);return res.status(400).json({error:"FILE_MODE_MISMATCH",message:`File extension is not valid for ${mode} submissions.`});}
    if(mode==="json" && levelId===3) {
      const result=await evaluateLevel3Json(file.buffer);
      const record=await createSubmission({ownerId:participant.id,teamName,levelId,mode:"json",sourceFileName:path.basename(file.originalname),artifactData:file.buffer,
        status:"needs_review",evaluation:{...result,suggestedScore:result.score}});
      return res.status(201).json({data:{...record,storedFileName:undefined,evaluation:{passed:false,method:"deterministic-json",summary:"Pending organizer review."}},message:"JSON received and auto-evaluated. Queued for organizer approval before score release."});
    }
    if(mode==="code" && ext===".cpp") {
      const record=await createSubmission({ownerId:participant.id,teamName,levelId,mode:"code",sourceFileName:path.basename(file.originalname),artifactData:file.buffer,
        status:"needs_review",evalStatus:"queued",evaluation:{passed:false,method:"cpp-runner",summary:"Queued for automatic C++ evaluation."}});
      return res.status(201).json({data:{...record,storedFileName:undefined,evaluation:{passed:false,method:"cpp-runner",summary:"Pending organizer review."}},message:"C++ file received and queued for automatic evaluation. Organizer approval will release the score."});
    }
    const record=await createSubmission({ownerId:participant.id,teamName,levelId,mode,sourceFileName:path.basename(file.originalname),artifactData:file.buffer,
      status:"needs_review",evaluation:{passed:false,method:"intake-only",summary:"Artifact safely stored. Automated SQL execution and source-code archive execution are not enabled in this build."}});
    return res.status(201).json({data:{...record,storedFileName:undefined},message:"Artifact received and queued for organizer review. It was not executed."});
  } catch(e){await removeFile(file);next(e);}
});

app.get("/api/v1/admin/overview",requireAdmin,async(_req,res,next)=>{
  try {
    const rows=await listSubmissions(); const cfg=await getPlatformConfig(); const event=await getSubmissionFreeze();
    res.json({data:{submissionCount:rows.length,evaluatedCount:rows.filter(x=>x.status==="evaluated").length,
      reviewCount:rows.filter(x=>x.status==="needs_review").length,rejectedCount:rows.filter(x=>x.status==="rejected").length,
      unlockedLevels:cfg.unlockedLevels,submissionsFrozen:event.frozen}});
  } catch(e){next(e);}
});
app.get("/api/v1/admin/participants",requireAdmin,async(_req,res,next)=>{
  try { res.json({data:await listParticipants()}); } catch(e){next(e);}
});
app.patch("/api/v1/admin/participants/:id",requireAdmin,async(req,res,next)=>{
  try {
    const parsed=z.object({status:z.enum(["active","locked"])}).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"INVALID_STATUS",message:"Set status to active or locked."});
    const participantId=req.params.id;
    if(typeof participantId!=="string")return res.status(400).json({error:"INVALID_PARTICIPANT_ID"});
    const participant=await updateParticipantStatus(participantId,parsed.data.status);
    if(!participant)return res.status(404).json({error:"PARTICIPANT_NOT_FOUND",message:"Participant account was not found."});
    res.json({data:participant,message:`Participant ${parsed.data.status}.`});
  }catch(e){next(e);}
});
app.get("/api/v1/admin/event-controls",requireAdmin,async(_req,res,next)=>{
  try { res.json({data:await getSubmissionFreeze()}); } catch(e){next(e);}
});
app.patch("/api/v1/admin/event-controls",requireAdmin,async(req,res,next)=>{
  try {
    const parsed=z.object({submissionsFrozen:z.boolean()}).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"INVALID_EVENT_CONTROL",message:"Provide submissionsFrozen as a boolean."});
    const data=await setSubmissionFreeze(parsed.data.submissionsFrozen);
    res.json({data,message:data.frozen?"Submissions are frozen.":"Submissions are open."});
  }catch(e){next(e);}
});
app.get("/api/v1/admin/submissions",requireAdmin,async(_req,res,next)=>{
  try { const rows=await listSubmissions();res.json({data:rows.map(({storedFileName,...safe})=>safe)}); } catch(e){next(e);}
});
app.get("/api/v1/admin/submissions/:id/artifact",requireAdmin,async(req,res,next)=>{
  try {
    const submissionId=req.params.id;
    if(typeof submissionId!=="string")return res.status(400).json({error:"INVALID_SUBMISSION_ID"});
    const artifact=await getSubmissionArtifact(submissionId);
    if(!artifact)return res.status(404).json({error:"ARTIFACT_NOT_FOUND",message:"This submission has no stored artifact."});
    return res.attachment(path.basename(artifact.sourceFileName)).send(artifact.data);
  } catch(e){next(e);}
});
app.patch("/api/v1/admin/submissions/:id",requireAdmin,async(req,res,next)=>{
  try {
    const schema=z.object({status:z.enum(["evaluated","needs_review","rejected"]),score:z.number().int().min(0).max(100).optional(),adminNote:z.string().max(500).optional()})
      .refine(value=>value.status!=="evaluated"||value.score!==undefined,{message:"An evaluated submission must include a score."});
    const parsed=schema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"INVALID_UPDATE",message:"Provide a valid status, optional score (0–100), and note."});
    const submissionId=req.params.id;
    if(typeof submissionId!=="string")return res.status(400).json({error:"INVALID_SUBMISSION_ID"});
    const row=await updateSubmission(submissionId,parsed.data);
    if(!row)return res.status(404).json({error:"SUBMISSION_NOT_FOUND"});
    res.json({data:row,message:"Submission updated."});
  }catch(e){next(e);}
});
app.post("/api/v1/admin/levels/:id/unlock",requireAdmin,async(req,res,next)=>{
  try {
    const id=Number(req.params.id);if(!levels.some(x=>x.id===id))return res.status(404).json({error:"LEVEL_NOT_FOUND"});
    const parsed=z.object({unlocked:z.boolean()}).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"INVALID_BODY",message:"Body must contain unlocked:boolean."});
    const data=await setLevelUnlocked(id,parsed.data.unlocked);res.json({data,message:`Level ${id} ${parsed.data.unlocked?"unlocked":"locked"}.`});
  }catch(e){next(e);}
});
app.get("/api/v1/admin/levels/:id/config",requireAdmin,async(req,res,next)=>{
  try {
    const id=Number(req.params.id);if(!levels.some(x=>x.id===id))return res.status(404).json({error:"LEVEL_NOT_FOUND"});
    const cfg=await getPlatformConfig();
    const resolved=await resolveLevels(cfg.unlockedLevels);
    res.json({data:resolved.find(x=>x.id===id)});
  }catch(e){next(e);}
});
app.put("/api/v1/admin/levels/:id/config",requireAdmin,async(req,res,next)=>{
  try {
    const id=Number(req.params.id);if(!levels.some(x=>x.id===id))return res.status(404).json({error:"LEVEL_NOT_FOUND"});
    const parsed=z.object({
      title:z.string().max(120).optional(),
      difficulty:z.string().max(60).optional(),
      type:z.enum(["api","sql","json","code","integrated"]).optional(),
      description:z.string().max(500).optional(),
      briefing:z.string().max(8000).optional(),
      deliverable:z.string().max(500).optional(),
      dataset:z.string().max(300).optional(),
      unlockScore:z.number().int().min(0).max(100).optional()
    }).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"INVALID_LEVEL_CONFIG",message:"Provide valid level configuration fields."});
    const saved=await setLevelOverride(id,parsed.data);
    res.json({data:saved,message:`Level ${id} configuration updated.`});
  }catch(e){next(e);}
});
app.get("/api/v1/admin/levels/:id/test-cases",requireAdmin,async(req,res,next)=>{
  try {
    const id=Number(req.params.id);if(!levels.some(x=>x.id===id))return res.status(404).json({error:"LEVEL_NOT_FOUND"});
    res.json({data:await getLevelTestCases(id)});
  }catch(e){next(e);}
});
app.put("/api/v1/admin/levels/:id/test-cases",requireAdmin,async(req,res,next)=>{
  try {
    const id=Number(req.params.id);if(!levels.some(x=>x.id===id))return res.status(404).json({error:"LEVEL_NOT_FOUND"});
    const parsed=z.object({
      testCases:z.array(z.object({
        input:z.string().max(16000),
        expectedOutput:z.string().max(16000)
      })).max(25)
    }).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"INVALID_TEST_CASES",message:"Provide up to 25 valid test cases."});
    const saved=await setLevelTestCases(id,parsed.data.testCases);
    res.json({data:saved,message:`Saved ${saved.length} test case(s) for Level ${id}.`});
  }catch(e){next(e);}
});

app.use((_req,res)=>res.status(404).json({error:"NOT_FOUND",message:"Route not found."}));
app.use((err:unknown,_req:Request,res:Response,_next:NextFunction)=>{
  const e=err as {message?:string;code?:string};
  if(e.code==="SUBMISSIONS_FROZEN")return res.status(423).json({error:e.code,message:e.message});
  if(e.code==="PARTICIPANT_LOCKED")return res.status(403).json({error:e.code,message:e.message});
  if(e.code==="23505")return res.status(409).json({error:"EMAIL_IN_USE",message:"An account with this email already exists."});
  if(e.code==="LIMIT_FILE_SIZE")return res.status(413).json({error:"FILE_TOO_LARGE",message:`Maximum artifact size is ${maxUploadMb} MB.`});
  if(e.message?.startsWith("Upload must"))return res.status(400).json({error:"INVALID_FILE_TYPE",message:e.message});
  if(e.message==="Origin is not allowed by CORS")return res.status(403).json({error:"CORS_REJECTED",message:"Origin is not allowed."});
  console.error("Unhandled request error",e);return res.status(500).json({error:"INTERNAL_ERROR",message:"Unexpected server error."});
});
export default app;
export { initializeStore };
