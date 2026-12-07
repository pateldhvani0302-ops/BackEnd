// CST3144 Full Stack Development - Coursework Back-End
// Student: Dhvani Patel (M01044472)
//
// Express.js REST API for the "After School Classes" app.
// Data is stored in MongoDB Atlas and accessed with the native MongoDB Node.js driver.

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");


require("dotenv").config({ path: path.join(__dirname, "config.env") });

const { MongoClient, ObjectId } = require("mongodb");

const uri =
    process.env.MONGODB_PREFIX +
    process.env.MONGODB_USERNAME + ":" +
    process.env.MONGODB_PASSWORD +
    process.env.MONGODB_URL;

const client = new MongoClient(uri);
const db = client.db(process.env.MONGODB_DBNAME || "afterschool");

const app = express();

// Allow the front-end (hosted on GitHub Pages, a different origin) to call this API
app.use(cors());

// Parse JSON request bodies (used by POST /orders and PUT /lessons/:id)
app.use(express.json());


// MIDDLEWARE A: Logger - outputs every request to the server console.
// Example line:
// [2026-12-01T14:03:22.115Z] PUT /lessons/6750... -> 200 (41 ms) body={"space":3}
// It shows: the time, HTTP method, URL, response status code, how long it took,
// and (for POST/PUT) the JSON body that was sent.
// ---------------------------------------------------------------------------
// My logger: prints time, method, URL, status code, time taken, and body for POST/PUT.
// It waits for "finish" so the status code is known. next() sends the request on.
app.use(function (request, response, next) {
    const start = Date.now();

    // "finish" fires once the response has been sent, so we know the status code
    response.on("finish", function () {
        let line = "[" + new Date().toISOString() + "] " +
            request.method + " " + request.originalUrl +
            " -> " + response.statusCode +
            " (" + (Date.now() - start) + " ms) from " + request.ip;
        if (request.method === "POST" || request.method === "PUT") {
            line += " body=" + JSON.stringify(request.body);
        }
        console.log(line);
    });

    next(); // pass the request on to the next middleware / route
});

// ---------------------------------------------------------------------------
// MIDDLEWARE B: Static file middleware for lesson images.
// GET /images/maths.svg -> returns the image file
// GET /images/nothing.png -> returns a 404 JSON error message
// ---------------------------------------------------------------------------
const imagesFolder = path.join(__dirname, "images");

app.use("/images", function (request, response, next) {
    // path.basename stops requests like /images/../server.js escaping the images folder
    const fileName = path.basename(decodeURIComponent(request.path));
    const filePath = path.join(imagesFolder, fileName);

    
    fs.stat(filePath, function (err, fileInfo) {
        if (err || !fileInfo.isFile()) {
            response.status(404).json({ error: "Image not found: " + fileName });
            return;
        }
        response.sendFile(filePath);
    });
});

// Helper: check that a string is a valid MongoDB ObjectId before using it
function isValidId(id) {
    return ObjectId.isValid(id) && String(new ObjectId(id)) === id;
}

// ---------------------------------------------------------------------------
// ROUTES
// ---------------------------------------------------------------------------

app.get("/", function (request, response) {
    response.json({
               message: "Welcome to the After School Classes API by Dhvani Patel (M01044472)",
        routes: [
            "GET /lessons",
            "GET /search?q=term",
            "GET /teachers",
            "GET /teachers/:id/lessons",
            "POST /orders",
            "PUT /lessons/:id",
            "GET /enrolment/:lessonid",
            "GET /images/:file"
        ]
    });
});

// REST A: GET /lessons - returns all the lessons as JSON
app.get("/lessons", async function (request, response, next) {
    try {
        const lessons = await db.collection("lessons").find({}).toArray();
        response.json(lessons);
    } catch (err) {
        next(err);
    }
});

// CHALLENGE: Search - GET /search?q=term
// Searches topic, location, price and space at the same time (case-insensitive).
// price and space are numbers, so $toString converts them to text before matching.
app.get("/search", async function (request, response, next) {
    try {
        const searchText = String(request.query.q || "").trim();

        // Empty search -> return everything (same as /lessons)
        if (searchText === "") {
            const all = await db.collection("lessons").find({}).toArray();
            response.json(all);
            return;
        }

        // Escape special regex characters so a search like "a+" or "(" cannot break the query
        const safeText = searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        const query = {
            $or: [
                { topic: { $regex: safeText, $options: "i" } },
                { location: { $regex: safeText, $options: "i" } },
                { $expr: { $regexMatch: { input: { $toString: "$price" }, regex: safeText, options: "i" } } },
                { $expr: { $regexMatch: { input: { $toString: "$space" }, regex: safeText, options: "i" } } }
            ]
        };

        const results = await db.collection("lessons").find(query).toArray();
        response.json(results);
    } catch (err) {
        next(err);
    }
});

// CHALLENGE: Teachers - GET /teachers returns every teacher
app.get("/teachers", async function (request, response, next) {
    try {
        const teachers = await db.collection("teachers").find({}).toArray();
        response.json(teachers);
    } catch (err) {
        next(err);
    }
});

// CHALLENGE: Teachers - GET /teachers/:id/lessons returns all lessons taught by one teacher
// Each teacher document stores an array "lessonIds" with the _id of every lesson they teach.
app.get("/teachers/:id/lessons", async function (request, response, next) {
    try {
        const teacherId = request.params.id;
        if (!isValidId(teacherId)) {
            response.status(400).json({ error: "Invalid teacher id" });
            return;
        }

        const teacher = await db.collection("teachers").findOne({ _id: new ObjectId(teacherId) });
        if (!teacher) {
            response.status(404).json({ error: "Teacher not found" });
            return;
        }

        const lessons = await db.collection("lessons")
            .find({ _id: { $in: teacher.lessonIds } })
            .toArray();
        response.json(lessons);
    } catch (err) {
        next(err);
    }
});

// GET /orders - returns every saved order (handy for checking orders in Postman)
app.get("/orders", async function (request, response, next) {
    try {
        const orders = await db.collection("orders").find({}).toArray();
        response.json(orders);
    } catch (err) {
        next(err);
    }
});
// REST B: POST /orders - saves a new order to the "orders" collection
// Expected body:
// { "name": "Jane Smith", "phone": "07123456789",
//   "lessons": [ { "lessonId": "<id>", "spaces": 2 }, ... ] }

app.post("/orders", async function (request, response, next) {
    try {
        const body = request.body || {};
        const name = String(body.name || "").trim();
        const phone = String(body.phone || "").trim();
        const items = Array.isArray(body.lessons) ? body.lessons : [];

        // Same validation as the front-end, repeated here so Postman requests are checked too
        if (!/^[A-Za-z]+( [A-Za-z]+)*$/.test(name)) {
            response.status(400).json({ error: "Name must contain letters only" });
            return;
        }
        if (!/^[0-9]{7,15}$/.test(phone)) {
            response.status(400).json({ error: "Phone must contain numbers only (7-15 digits)" });
            return;
        }
        if (items.length === 0) {
            response.status(400).json({ error: "Order must contain at least one lesson" });
            return;
        }

        const orderLessons = [];
        for (const item of items) {
            const spaces = Number(item.spaces);
            if (!isValidId(String(item.lessonId)) || !Number.isInteger(spaces) || spaces < 1) {
                response.status(400).json({ error: "Each lesson needs a valid lessonId and spaces >= 1" });
                return;
            }
            orderLessons.push({ lessonId: new ObjectId(String(item.lessonId)), spaces: spaces });
        }

        const order = {
            name: name,
            phone: phone,
            lessonIDs: orderLessons.map(function (l) { return l.lessonId; }),
            lessons: orderLessons, // lessonId + number of spaces for each lesson
            totalSpaces: orderLessons.reduce(function (sum, l) { return sum + l.spaces; }, 0),
            createdAt: new Date()
        };

        const result = await db.collection("orders").insertOne(order);
        response.status(201).json({ message: "Order saved", orderId: result.insertedId });
    } catch (err) {
        next(err);
    }
});

// REST C: PUT /lessons/:id - updates ANY attribute(s) of one lesson.
// The body is used with $set, so { "space": 3 } sets space to exactly 3 (not just +1 / -1),
// and { "price": 120, "location": "Hendon" } would update those two fields instead.
app.put("/lessons/:id", async function (request, response, next) {
    try {
        const lessonId = request.params.id;
        if (!isValidId(lessonId)) {
            response.status(400).json({ error: "Invalid lesson id" });
            return;
        }

        const updates = Object.assign({}, request.body);
        delete updates._id; // the _id of a document can never be changed

        if (Object.keys(updates).length === 0) {
            response.status(400).json({ error: "Request body has no fields to update" });
            return;
        }
        if ("space" in updates && (!Number.isInteger(updates.space) || updates.space < 0)) {
            response.status(400).json({ error: "space must be a whole number >= 0" });
            return;
        }

        const result = await db.collection("lessons").updateOne(
            { _id: new ObjectId(lessonId) },
            { $set: updates }
        );

        if (result.matchedCount === 0) {
            response.status(404).json({ error: "Lesson not found" });
            return;
        }
        response.json({ message: "Lesson updated", matched: result.matchedCount, modified: result.modifiedCount });
    } catch (err) {
        next(err);
    }
});

// CHALLENGE: Enrolment - GET /enrolment/:lessonid
// Returns how many spaces have been bought for a lesson, by adding up "spaces"
// for that lesson across every order in the orders collection.

app.get("/enrolment/:lessonid", async function (request, response, next) {
    try {
        const lessonId = request.params.lessonid;
        if (!isValidId(lessonId)) {
            response.status(400).json({ error: "Invalid lesson id" });
            return;
        }
        const id = new ObjectId(lessonId);

        const lesson = await db.collection("lessons").findOne({ _id: id });
        if (!lesson) {
            response.status(404).json({ error: "Lesson not found" });
            return;
        }

        // Find every order that contains this lesson
        const orders = await db.collection("orders").find({ "lessons.lessonId": id }).toArray();

        let enrolment = 0;
        for (const order of orders) {
            for (const item of order.lessons) {
                if (item.lessonId.equals(id)) {
                    enrolment += item.spaces;
                }
            }
        }

        response.json({ lessonId: lessonId, topic: lesson.topic, location: lesson.location, enrolment: enrolment });
    } catch (err) {
        next(err);
    }
});

// Any other URL -> 404 JSON
app.use(function (request, response) {
    response.status(404).json({ error: "Route not found: " + request.method + " " + request.originalUrl });
});

// Error handler -> 500 JSON (and the error is printed in the server log)
app.use(function (err, request, response, next) {
    console.error("Server error:", err.message);
    response.status(500).json({ error: "Internal server error" });
});

// render.com tells the app which port to use through process.env.PORT
const port = process.env.PORT || 3000;

client.connect()
    .then(function () {
        console.log("Connected to MongoDB Atlas");
        app.listen(port, function () {
            console.log("Server started on port " + port);
        });
    })
    .catch(function (err) {
        console.error("Could not connect to MongoDB:", err.message);
        process.exit(1);
    });
