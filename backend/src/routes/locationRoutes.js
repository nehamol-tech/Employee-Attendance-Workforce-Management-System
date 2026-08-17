const express = require("express");
const { updateLiveLocation, getLiveLocations, submitPings, listPings } = require("../controllers/locationController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

router.post("/update", updateLiveLocation);
router.get("/live", requireAdmin, getLiveLocations);

router.post("/", submitPings);
router.get("/", listPings);

module.exports = router;
