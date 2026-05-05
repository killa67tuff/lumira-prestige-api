const express = require("express");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

const ADMIN_PASSWORD = "AdminSilverKey"; // change si besoin

// ===============================
// DATABASE
// ===============================
let database = {};
try {
    database = JSON.parse(fs.readFileSync("keys.json"));
} catch {
    database = {};
}

function saveDB() {
    fs.writeFileSync("keys.json", JSON.stringify(database, null, 2));
}

// ===============================
// VERIFY
// ===============================
app.get("/verify", (req, res) => {
    const { key, hwid } = req.query;
    const data = database[key];

    if (!data) {
        return res.json({ valid: false, reason: "invalid_key" });
    }

    if (data.banned) {
        return res.json({ valid: false, reason: "banned" });
    }

    if (data.expires && Date.now() > data.expires) {
        delete database[key];
        saveDB();
        return res.json({ valid: false, reason: "expired" });
    }

    // 🔒 First HWID bind
    if (!data.hwid) {
        data.hwid = hwid;
    }
    // 🚫 HWID mismatch = BAN
    else if (data.hwid !== hwid) {
        data.banned = true;
        saveDB();
        return res.json({
            valid: false,
            reason: "hwid_mismatch_banned"
        });
    }

    data.lastUsed = Date.now();
    saveDB();

    res.json({ valid: true });
});

// ===============================
// GENERATE (CUSTOM KEY NAME)
// ===============================
app.get("/generate", (req, res) => {
    const { admin, key, days } = req.query;

    if (admin !== ADMIN_PASSWORD) {
        return res.json({ error: "Unauthorized" });
    }

    if (!key) {
        return res.json({ error: "Key name required" });
    }

    if (database[key]) {
        return res.json({ error: "Key already exists" });
    }

    const expireTime =
        Date.now() + (parseInt(days) || 1) * 86400000;

    database[key] = {
        hwid: null,
        expires: expireTime,
        banned: false,
        createdAt: Date.now(),
        lastUsed: null
    };

    saveDB();
    res.json({ key });
});

// ===============================
// RESET HWID (ADMIN)
// ===============================
app.get("/reset-hwid", (req, res) => {
    const { admin, key } = req.query;

    if (admin !== ADMIN_PASSWORD) {
        return res.json({ error: "Unauthorized" });
    }

    if (!database[key]) {
        return res.json({ error: "Key not found" });
    }

    database[key].hwid = null;
    database[key].banned = false; // optionnel : enlève le ban
    saveDB();

    res.json({ success: true });
});

// ===============================
// DELETE
// ===============================
app.get("/delete", (req, res) => {
    const { admin, key } = req.query;

    if (admin !== ADMIN_PASSWORD) {
        return res.json({ error: "Unauthorized" });
    }

    delete database[key];
    saveDB();

    res.json({ success: true });
});

// ===============================
// BAN
// ===============================
app.get("/ban", (req, res) => {
    const { admin, key } = req.query;

    if (admin !== ADMIN_PASSWORD) {
        return res.json({ error: "Unauthorized" });
    }

    if (!database[key]) {
        return res.json({ error: "Key not found" });
    }

    database[key].banned = true;
    saveDB();

    res.json({ success: true });
});

// ===============================
// DASHBOARD
// ===============================
app.get("/dashboard", (req, res) => {
    const { admin } = req.query;

    if (admin !== ADMIN_PASSWORD) {
        return res.send("Unauthorized");
    }

    let html = `
    <html>
    <body style="background:#111;color:white;font-family:Arial;padding:20px">
    <h1>🔐 Key Dashboard</h1>

    <input id="key" placeholder="Key name (SilverKey)">
    <input id="days" placeholder="Days">
    <button onclick="gen()">Generate</button>

    <script>
    async function gen(){
        let key = document.getElementById("key").value;
        let days = document.getElementById("days").value || 1;
        if(!key) return alert("Enter key name");

        let res = await fetch(
            "/generate?admin=${ADMIN_PASSWORD}&key=" +
            encodeURIComponent(key) +
            "&days=" + days
        );

        let data = await res.json();
        if(data.error) return alert(data.error);

        alert("Key created: " + data.key);
        location.reload();
    }

    async function del(k){
        await fetch("/delete?admin=${ADMIN_PASSWORD}&key=" + k);
        location.reload();
    }

    async function ban(k){
        await fetch("/ban?admin=${ADMIN_PASSWORD}&key=" + k);
        location.reload();
    }

    async function resetHWID(k){
        await fetch("/reset-hwid?admin=${ADMIN_PASSWORD}&key=" + k);
        alert("HWID reset for " + k);
        location.reload();
    }
    </script>
    `;

    for (let key in database) {
        let k = database[key];

        let exp = new Date(k.expires).toLocaleString();
        let last = k.lastUsed
            ? new Date(k.lastUsed).toLocaleString()
            : "Never";

        html += `
        <div style="background:#222;padding:10px;margin:10px;border-radius:8px">
        <b>${key}</b><br>
        HWID: ${k.hwid || "none"}<br>
        Last Used: ${last}<br>
        Exp: ${exp}<br>
        Status: ${k.banned ? "🔴 BANNED" : "🟢 ACTIVE"}<br><br>

        <button onclick="resetHWID('${key}')">Reset HWID</button>
        <button onclick="ban('${key}')">Ban</button>
        <button onclick="del('${key}')">Delete</button>
        </div>
        `;
    }

    html += "</body></html>";
    res.send(html);
});

app.listen(PORT, () =>
    console.log("Server running on port " + PORT)
);