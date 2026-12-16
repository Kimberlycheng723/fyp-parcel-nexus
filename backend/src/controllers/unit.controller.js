import { searchUnits } from "../services/unit.service.js";

export async function searchUnitsForRegistration(req, res) {
  const result = await searchUnits({
    search: req.query.search,
    requireResident: req.query.requireResident === 'true'
  });

  return res.json(result);
}
