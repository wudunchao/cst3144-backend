const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const { MongoClient, ObjectId } = require("mongodb");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

// Logger middleware: records timestamp, HTTP method, request URL, and client IP
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.url} - IP: ${req.ip}`);
  next();
});

// Static file middleware: serves lesson subject icons from /images or returns 404
app.use("/images", (req, res, next) => {
  const filePath = path.join(__dirname, "images", req.url);
  fs.access(filePath, fs.constants.F_OK, (err) => {
    if (err) {
      return res.status(404).json({ error: "Image file does not exist." });
    }
    express.static(path.join(__dirname, "images"))(req, res, next);
  });
});
// Initialize MongoDB Atlas client connection using environment URI
const client = new MongoClient(process.env.MONGODB_URI);
let db;

async function startServer() {
  try {
    await client.connect();
    db = client.db("afterschool");
    console.log("Connected to MongoDB Atlas successfully!");

   // GET /lessons: fetch all available after-school lessons from MongoDB collection 
    app.get("/lessons", async (req, res) => {
      try {
        const lessons = await db.collection("lessons").find({}).toArray();
        res.json(lessons);
      } catch (error) {
        res.status(500).json({ error: "Failed to fetch lessons" });
      }
    });

    // POST /orders: validate and insert a new student booking order into MongoDB
    app.post("/orders", async (req, res) => {
      try {
        const order = req.body;
        const result = await db.collection("orders").insertOne(order);
        res.status(201).json({ message: "Order created", orderId: result.insertedId });
      } catch (error) {
        res.status(500).json({ error: "Failed to create order" });
      }
    });

    // PUT /lessons/:id: update lesson attributes (such as remaining spaces) in MongoDB
    app.put("/lessons/:id", async (req, res) => {
      try {
        const lessonId = req.params.id;
        const updates = req.body;
        const result = await db.collection("lessons").updateOne(
          { _id: new ObjectId(lessonId) },
          { $set: updates }
        );
        if (result.matchedCount === 0) {
          return res.status(404).json({ error: "Lesson not found" });
        }
        res.json({ message: "Lesson updated successfully" });
      } catch (error) {
        res.status(500).json({ error: "Failed to update lesson" });
      }
    });

    // GET /search: search lessons across topic, location, price, and space
    app.get("/search", async (req, res) => {
      try {
        const q = (req.query.q || "").trim();
        const lessons = await db.collection("lessons").find({}).toArray();
        if (!q) return res.json(lessons);
        const regex = new RegExp(q, "i");
        const filtered = lessons.filter(
          (item) =>
            regex.test(item.topic) ||
            regex.test(item.location) ||
            regex.test(String(item.price)) ||
            regex.test(String(item.space))
        );
        res.json(filtered);
      } catch (error) {
        res.status(500).json({ error: "Search failed" });
      }
    });

    // GET /enrolment/:lessonid: return total purchased spaces for a lesson
    app.get("/enrolment/:lessonid", async (req, res) => {
      try {
        const lessonId = req.params.lessonid;
        const orders = await db.collection("orders").find({ lessonIDs: lessonId }).toArray();
        let totalEnrolled = 0;
        orders.forEach((order) => {
          const count = order.lessonIDs.filter((id) => id === lessonId).length;
          totalEnrolled += count;
        });
        res.json({ lessonId, enrolled: totalEnrolled });
      } catch (error) {
        res.status(500).json({ error: "Failed to fetch enrolment" });
      }
    });

    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("MongoDB connection failed:", err);
  }
}

startServer();