import { describe, expect, it } from "vitest";
import * as scoring from "../src/scoring.js";
import { ATTRIBUTION_LEVELS, DOMAINS, METHODS, ZONES } from "../src/taxonomy.js";

describe("scoring", () => {
  it("score de base", () => {
    const r = scoring.computeScore("conflict", 0, 0, false, [], "justice");
    expect(r.raw_score).toBe(2.0);
  });

  it("assassinat en Allemagne (UE/OTAN)", () => {
    const r = scoring.computeScore("nato_eu", 1, 0, false, [], "justice");
    expect(r.components).toEqual({ W_zone: 3.0, W_humain: 4.0, W_escalade: 0.0 });
    expect(r.raw_score).toBe(9.0);
  });

  it("massacre en zone de conflit", () => {
    const r = scoring.computeScore("conflict", 458, 0, false, [], "officiel");
    expect(r.components).toEqual({ W_zone: 0.0, W_humain: 6.0, W_escalade: 0.0 });
    expect(r.raw_score).toBe(8.0);
    expect(r.score).toBe(Math.round(8.0 * 0.95 * 100) / 100);
  });

  it("incursion de drones en Pologne", () => {
    const r = scoring.computeScore(
      "nato_eu",
      0,
      0,
      false,
      ["interception_armee", "article_4_otan"],
      "officiel",
    );
    expect(r.raw_score).toBe(7.0);
    expect(r.score).toBe(Math.round(7.0 * 0.95 * 100) / 100);
  });

  it("plafond à 10", () => {
    const r = scoring.computeScore("nato_eu", 15, 20, true, ["article_4_otan"], "justice");
    expect(r.raw_score).toBe(10.0);
  });

  it("gravité absolue", () => {
    const massacre = scoring.computeScore("conflict", 458, 0, false, [], "officiel");
    const attendu = Math.round(8.0 * 0.95 * 100) / 100;
    expect(massacre.absolute_score).toBe(attendu);
    expect(massacre.absolute_score).toBe(massacre.score);
    const assassinat = scoring.computeScore("nato_eu", 1, 0, false, [], "justice");
    expect(assassinat.absolute_score).toBeLessThan(assassinat.score);
    const cypher = scoring.computeScore("conflict", 0, 0, false, [], "justice");
    expect(cypher.raw_absolute_score).toBe(cypher.raw_score);
  });

  it("multiplicateur d'attribution", () => {
    const confirmed = scoring.computeScore("nato_eu", 2, 0, false, [], "justice");
    const disputed = scoring.computeScore("nato_eu", 2, 0, false, [], "dispute");
    expect(disputed.score).toBeLessThan(confirmed.score);
    expect(confirmed.score).toBe(9.0);
  });

  it("zone invalide", () => {
    expect(() => scoring.computeScore("mars", 0, 0, false, [], "justice")).toThrow();
  });
});

describe("paliers de scoring", () => {
  it("paliers de W_humain", () => {
    const cas: [[number, number, boolean], number][] = [
      [[0, 0, false], 0.0],
      [[0, 3, false], 2.0],
      [[0, 0, true], 2.0],
      [[1, 0, false], 4.0],
      [[10, 0, false], 4.0],
      [[11, 0, false], 6.0],
      [[500, 20, true], 6.0],
    ];
    for (const [[dead, wounded, critical], attendu] of cas) {
      expect(scoring.wHumain(dead, wounded, critical)).toBe(attendu);
    }
  });

  it("flag d'escalade inconnu", () => {
    expect(() =>
      scoring.computeScore("nato_eu", 0, 0, false, ["declaration_guerre"], "officiel"),
    ).toThrow(/escalade/);
  });

  it("attribution inconnue", () => {
    expect(() => scoring.computeScore("nato_eu", 0, 0, false, [], "on_dit_que")).toThrow();
  });

  it("ordre des multiplicateurs", () => {
    const score = (attr: string) =>
      scoring.computeScore("nato_eu", 1, 0, false, [], attr).score;
    expect(score("justice")).toBeGreaterThan(score("officiel"));
    expect(score("officiel")).toBeGreaterThan(score("faisceau_d_indices"));
    expect(score("faisceau_d_indices")).toBeGreaterThan(score("dispute"));
  });

  it("l'escalade compte une seule fois", () => {
    const unFlag = scoring.computeScore("conflict", 0, 0, false, ["article_4_otan"], "justice");
    const troisFlags = scoring.computeScore(
      "conflict",
      0,
      0,
      false,
      ["article_4_otan", "interception_armee", "violation_traite"],
      "justice",
    );
    expect(troisFlags.raw_score).toBe(unFlag.raw_score);
  });
});

describe("taxonomie", () => {
  it("chaque méthode est rattachée à un domaine", () => {
    for (const [domain, methods] of Object.entries(METHODS)) {
      expect(domain in DOMAINS).toBe(true);
      expect(methods.length).toBeGreaterThan(0);
    }
    const tous = new Set(Object.values(METHODS).flat());
    const total = Object.values(METHODS).reduce((acc, m) => acc + m.length, 0);
    expect(tous.size).toBe(total);
  });

  it("zones et attributions complètes", () => {
    for (const zone of Object.values(ZONES)) {
      expect("weight" in zone && "label" in zone).toBe(true);
    }
    for (const attr of Object.values(ATTRIBUTION_LEVELS)) {
      expect(attr.multiplier).toBeGreaterThan(0);
      expect(attr.multiplier).toBeLessThanOrEqual(1.0);
      expect("label" in attr).toBe(true);
    }
  });
});
