// Seeds MongoDB Atlas with the starting data for the coursework.
// Run once with:  npm run seed
//
// WARNING: this empties the lessons, teachers and orders collections first,
// so only run it when you want to reset the database.

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "config.env") });
const { MongoClient } = require("mongodb");

const uri =
    process.env.MONGODB_PREFIX +
    process.env.MONGODB_USERNAME + ":" +
    process.env.MONGODB_PASSWORD +
    process.env.MONGODB_URL;

const client = new MongoClient(uri);

const lessonsData = require("./data/lessons.json");

// Each teacher teaches one or more lessons (matched by topic below)
const teachersData = [
    { firstName: "Sarah",  lastName: "Ahmed",  topics: ["Maths", "Coding", "Robotics"] },
    { firstName: "James",  lastName: "Wilson", topics: ["English", "Drama"] },
    { firstName: "Priya",  lastName: "Shah",   topics: ["Science", "Chess"] },
    { firstName: "Marco",  lastName: "Rossi",  topics: ["Music", "Art", "French"] },
    { firstName: "Emma",   lastName: "Clarke", topics: ["Football", "Swimming"] }
];

async function seed() {
    await client.connect();
    const db = client.db(process.env.MONGODB_DBNAME || "afterschool");

    // Reset the collections
    await db.collection("lessons").deleteMany({});
    await db.collection("teachers").deleteMany({});
    await db.collection("orders").deleteMany({});

    // 1. Insert the lessons (MongoDB gives each one an _id)
    const lessonResult = await db.collection("lessons").insertMany(lessonsData.map(function (l) {
        return Object.assign({}, l);
    }));
    console.log("Inserted " + lessonResult.insertedCount + " lessons");

    const lessons = await db.collection("lessons").find({}).toArray();

    // 2. Insert the teachers, storing the _id of every lesson they teach in lessonIds
    const teachers = teachersData.map(function (t) {
        const lessonIds = lessons
            .filter(function (l) { return t.topics.includes(l.topic); })
            .map(function (l) { return l._id; });
        return { firstName: t.firstName, lastName: t.lastName, lessonIds: lessonIds };
    });
    const teacherResult = await db.collection("teachers").insertMany(teachers);
    console.log("Inserted " + teacherResult.insertedCount + " teachers");

    // 3. Make sure the (empty) orders collection exists so it shows in Atlas
    const existing = await db.listCollections({ name: "orders" }).toArray();
    if (existing.length === 0) {
        await db.createCollection("orders");
    }
    console.log("Orders collection ready");

    await client.close();
}

seed().catch(function (err) {
    console.error("Seeding failed:", err.message);
    process.exit(1);
});
