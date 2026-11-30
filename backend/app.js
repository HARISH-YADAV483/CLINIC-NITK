import "dotenv/config";
import express from "express";
import cors from "cors";
import testroutes from "./routes/testroutes.js";
import authroutes from "./routes/authroutes.js";
import appointmentRoutes from "./routes/appointmentRoutes.js";

const app = express();

export const allowedOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map((url) => url.trim())
  : "*";

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());

app.use("/test", testroutes);
app.use("/auth", authroutes);
app.use("/appointments", appointmentRoutes);

app.get("/", (req, res) => {
  res.send("backend is running");
});

export default app;
