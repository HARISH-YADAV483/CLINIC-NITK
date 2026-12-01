import "dotenv/config";
import mongoose from "mongoose";
import { createServer } from "http";
import { Server } from "socket.io";
import app, { allowedOrigins } from "./app.js";
import { expirePastAppointments } from "./controllers/appointmentController.js";
import { patientmodel } from "./models/patientmodel.js";

const PORT = process.env.PORT || 5004;

const connectDB = async () => {
  if (!process.env.MONGODB_URL) {
    throw new Error("MONGODB_URL is not defined in environment variables");
  }
  await mongoose.connect(process.env.MONGODB_URL);
  console.log("mongodb connected ...");
  // Drop legacy unique index on patientname if present so patients are checked by contact number
  await patientmodel.collection.dropIndex("patientname_1").catch(() => {});
};

const startServer = async () => {
  try {
    await connectDB();

    const httpServer = createServer(app);
    const io = new Server(httpServer, {
      cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"],
        credentials: true,
      },
    });

    // Make io accessible in route handlers via req.app.get("io")
    app.set("io", io);

    // Run auto-expiration on startup and every 60 seconds
    await expirePastAppointments(io);
    setInterval(() => {
      expirePastAppointments(io).catch((err) =>
        console.error("Auto-expire error:", err)
      );
    }, 60 * 1000);

    io.on("connection", (socket) => {
      console.log("Client connected:", socket.id);
      socket.on("disconnect", () => {
        console.log("Client disconnected:", socket.id);
      });
    });

    httpServer.listen(PORT, () => {
      console.log(`app is running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
