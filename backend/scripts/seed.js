// Populates a real MongoDB (Atlas or otherwise, whatever MONGODB_URI in
// .env points to) with an admin, 3 vehicles, and 10 employees, so the live
// HTTP API can be exercised from Postman. Safe by default: refuses to touch
// a database that already has employees in it unless you pass --reset.
//
// Usage:
//   node scripts/seed.js            create data (fails if employees already exist)
//   node scripts/seed.js --reset    wipe all app collections first, then create fresh data
require("dotenv").config({ quiet: true }); // suppress dotenv's promotional log banner

const path = require("path");
const bcrypt = require("bcrypt");
const fs = require("fs");
const connectDB = require(path.join(__dirname, "../src/config/db"));
const Employee = require(path.join(__dirname, "../src/models/Employee"));
const Vehicle = require(path.join(__dirname, "../src/models/Vehicle"));
const Attendance = require(path.join(__dirname, "../src/models/Attendance"));
const Leave = require(path.join(__dirname, "../src/models/Leave"));
const FuelEntry = require(path.join(__dirname, "../src/models/FuelEntry"));
const LocationPing = require(path.join(__dirname, "../src/models/LocationPing"));
const Holiday = require(path.join(__dirname, "../src/models/Holiday"));

const PIN_SALT_ROUNDS = 10;
const RESET = process.argv.includes("--reset");

const EMPLOYEE_NAMES = [
  "Ramesh Kumar",
  "Suresh Yadav",
  "Vikram Singh",
  "Anil Sharma",
  "Deepak Verma",
  "Rajesh Patil",
  "Sanjay Mishra",
  "Manoj Gupta",
  "Ashok Rao",
  "Vijay Nair",
];

const VEHICLES = [
  { vehicleNumber: "MH12AB1234", type: "van", tankCapacityLitres: 45 },
  { vehicleNumber: "MH12CD5678", type: "bike", tankCapacityLitres: 15 },
  { vehicleNumber: "MH12EF9012", type: "car", tankCapacityLitres: 40 },
];

function randomPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

async function main() {
  if (process.env.MONGODB_URI.includes("<user>") || process.env.MONGODB_URI.includes("<cluster>")) {
    console.error(
      "MONGODB_URI in backend/.env is still the placeholder. Set up a free MongoDB Atlas cluster and paste " +
        "its connection string in .env before running this script -- see the comment above MONGODB_URI there."
    );
    process.exit(1);
  }

  await connectDB();
  console.log("Connected to MongoDB.\n");

  const existingCount = await Employee.countDocuments();
  if (existingCount > 0 && !RESET) {
    console.log(
      `This database already has ${existingCount} employee(s). Refusing to seed on top of existing data.\n` +
        `Re-run with --reset to wipe all app collections and start fresh:\n  node scripts/seed.js --reset`
    );
    process.exit(1);
  }

  if (RESET) {
    console.log("Wiping existing data (--reset)...");
    await Promise.all([
      Employee.deleteMany({}),
      Vehicle.deleteMany({}),
      Attendance.deleteMany({}),
      Leave.deleteMany({}),
      FuelEntry.deleteMany({}),
      LocationPing.deleteMany({}),
      Holiday.deleteMany({}),
    ]);
  }

  // --- Vehicles ---
  const vehicles = await Vehicle.insertMany(VEHICLES);
  console.log(`Created ${vehicles.length} vehicles.`);

  // --- Admin ---
  const adminPin = randomPin();
  const admin = await Employee.create({
    employeeCode: "ADMIN-01",
    name: "Admin",
    phone: "9000000000",
    pinHash: await bcrypt.hash(adminPin, PIN_SALT_ROUNDS),
    role: "admin",
  });

  // --- Employees (first 3 get a vehicle, matching a 10-staff/3-vehicle field team) ---
  const credentials = [{ employeeCode: admin.employeeCode, name: admin.name, role: "admin", pin: adminPin, vehicle: null }];

  for (let i = 0; i < EMPLOYEE_NAMES.length; i++) {
    const employeeCode = `AADRIK-${String(i + 1).padStart(3, "0")}`;
    const pin = randomPin();
    const assignedVehicle = i < vehicles.length ? vehicles[i]._id : null;

    await Employee.create({
      employeeCode,
      name: EMPLOYEE_NAMES[i],
      phone: `90000000${String(i + 1).padStart(2, "0")}`,
      pinHash: await bcrypt.hash(pin, PIN_SALT_ROUNDS),
      role: "employee",
      weeklyOffDays: [0],
      assignedVehicle,
    });

    credentials.push({
      employeeCode,
      name: EMPLOYEE_NAMES[i],
      role: "employee",
      pin,
      vehicle: assignedVehicle ? vehicles[i].vehicleNumber : null,
    });
  }
  console.log(`Created 1 admin + ${EMPLOYEE_NAMES.length} employees.`);

  // --- A couple of holidays so the report engine has something to show ---
  await Holiday.insertMany([
    { date: "2026-08-15", name: "Independence Day" },
    { date: "2026-08-27", name: "Company Holiday" },
  ]);
  console.log("Created 2 holidays.\n");

  // --- Print + save credentials (PINs are only ever visible once) ---
  console.log("=".repeat(72));
  console.log("LOGIN CREDENTIALS -- share each employee's row with them via WhatsApp");
  console.log("=".repeat(72));
  console.log("employeeCode".padEnd(14) + "name".padEnd(18) + "role".padEnd(11) + "PIN".padEnd(7) + "vehicle");
  console.log("-".repeat(72));
  for (const c of credentials) {
    console.log(
      c.employeeCode.padEnd(14) + c.name.padEnd(18) + c.role.padEnd(11) + c.pin.padEnd(7) + (c.vehicle || "-")
    );
  }
  console.log("=".repeat(72));

  const outPath = path.join(__dirname, "seed-output.json");
  fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), credentials }, null, 2));
  console.log(`\nSaved to ${outPath} (gitignored -- contains plaintext PINs, do not commit or share the file itself).`);

  console.log(`\nLogin endpoint for Postman: POST {{baseUrl}}/api/auth/login`);
  console.log(`Body: { "employeeCode": "AADRIK-001", "pin": "<from table above>", "deviceId": "postman-test-device" }`);

  process.exit(0);
}

main().catch((err) => {
  console.error("\nSeed failed:", err);
  process.exit(1);
});
