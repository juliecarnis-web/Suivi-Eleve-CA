import { jsPDF } from 'jspdf';
import { ComputedPeriodStats, ComputedStudentAbsenceSummary, formatDateFr } from './absences';

export interface PdfAlertMonthDetail {
  monthKey: string;
  monthLabel: string;
  unjustified: number;
  absent: number;
}

export interface PdfAlertStudentEntry {
  studentId: string;
  firstName: string;
  lastName: string;
  grade: string;
  absentHalfDays: number;
  justifiedHalfDays: number;
  unjustifiedHalfDays: number;
  absenceRate: number;
  maxMonthKey: string;
  maxMonthUnjustified: number;
  alertMonths: PdfAlertMonthDetail[];
}

export interface PdfStudentChartItem {
  studentId: string;
  name: string;
  justifiees: number;
  nonJustifiees: number;
  total: number;
  isAlert: boolean;
  peakMonth?: string;
}

export interface ExportAbsencePdfParams {
  title: string;
  schoolYear: string;
  gradeLabel?: string;
  teacherName?: string;
  summary: ComputedPeriodStats;
  rows: ComputedPeriodStats[];
  studentRows?: ComputedStudentAbsenceSummary[];
  alertStudents?: PdfAlertStudentEntry[];
  alertStudentIds?: Set<string>;
  studentChartItems?: PdfStudentChartItem[];
  studentChartSubtitle?: string;
  showMonthlyThresholdLine?: boolean;
  includeStudentDetail?: boolean;
}

const MONTHLY_ALERT_THRESHOLD = 4; // Seuil légal DSDEN : 4 demi-journées non justifiées sur un mois

function fmtNum(val: number, decimals = 1): string {
  const rounded = decimals === 0 ? Math.round(val) : Number(val.toFixed(decimals));
  return String(rounded).replace('.', ',');
}

function computeNiceAxisMax(rawMax: number, minMax = 4): number {
  const safe = Math.max(minMax, rawMax);
  if (safe <= 4) return 4;
  if (safe <= 8) return 8;
  if (safe <= 12) return 12;
  if (safe <= 16) return 16;
  if (safe <= 20) return 20;
  const step = Math.ceil(safe / 4);
  if (step <= 10) return Math.ceil(safe / 4) * 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(step)));
  const niceStep = Math.ceil(step / magnitude) * magnitude;
  return niceStep * 4;
}

/**
 * Dessine en vectoriel natif le graphique d'évolution de la classe
 * (barres empilées Justifiées / Non justifiées + courbe Taux %).
 */
function drawClassEvolutionChartVector(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  rows: ComputedPeriodStats[]
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, width, height, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text("Évolution du taux d'absence et volume classe (demi-journées)", x + 4, y + 6.2);

  if (rows.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Aucune donnée sur la période sélectionnée.', x + width / 2, y + height / 2, {
      align: 'center',
    });
    return;
  }

  const plotX = x + 15;
  const plotY = y + 12;
  const plotW = width - 29; // Laisse de la place pour axe gauche (15mm) et axe droit (14mm)
  const plotH = height - 29; // Laisse de la place pour labels X et légende

  const rawMaxBars = Math.max(
    0,
    ...rows.map((r) => (Number(r.justifiedHalfDays) || 0) + (Number(r.unjustifiedHalfDays) || 0))
  );
  const rawMaxRate = Math.max(0, ...rows.map((r) => Number(r.absenceRate) || 0));

  const maxBars = computeNiceAxisMax(rawMaxBars * 1.12, 4);
  const maxRate = computeNiceAxisMax(rawMaxRate * 1.2, 4);

  // Grille horizontale + graduations Y gauche (½j) et Y droite (%)
  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i++) {
    const ratio = i / gridSteps;
    const gy = plotY + plotH - ratio * plotH;

    if (i === 0) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([], 0);
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.setLineDashPattern([1.2, 1.2], 0);
    }
    doc.line(plotX, gy, plotX + plotW, gy);
    doc.setLineDashPattern([], 0);

    const barTickVal = Math.round((maxBars * ratio) * 10) / 10;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(fmtNum(barTickVal, 0), plotX - 2, gy + 1, { align: 'right' });

    const rateTickVal = Math.round((maxRate * ratio) * 10) / 10;
    doc.setTextColor(79, 70, 229);
    doc.text(`${fmtNum(rateTickVal, 0)}%`, plotX + plotW + 2, gy + 1, { align: 'left' });
  }

  // Titre vertical axe gauche
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('½j', x + 4, plotY + 2);
  doc.setTextColor(79, 70, 229);
  doc.text('Taux', x + width - 4, plotY + 2, { align: 'right' });

  // Barres empilées + coordonnées courbe
  const n = rows.length;
  const slotW = plotW / n;
  const barW = Math.min(16, Math.max(4, slotW * 0.54));
  const linePoints: Array<{ cx: number; cy: number; rate: number }> = [];

  rows.forEach((row, idx) => {
    const cx = plotX + (idx + 0.5) * slotW;
    const just = Math.max(0, Number(row.justifiedHalfDays) || 0);
    const unjust = Math.max(0, Number(row.unjustifiedHalfDays) || 0);
    const rate = Math.max(0, Number(row.absenceRate) || 0);

    const justH = (just / maxBars) * plotH;
    const unjustH = (unjust / maxBars) * plotH;
    const barX = cx - barW / 2;

    if (justH > 0.1) {
      doc.setFillColor(148, 163, 184); // Slate 400
      doc.rect(barX, plotY + plotH - justH, barW, justH, 'F');
    }
    if (unjustH > 0.1) {
      doc.setFillColor(245, 158, 11); // Amber 500
      doc.rect(barX, plotY + plotH - justH - unjustH, barW, unjustH, 'F');
    }

    const py = plotY + plotH - (rate / maxRate) * plotH;
    linePoints.push({ cx, cy: py, rate });

    // Label axe X
    const shortName = row.label.replace(/\s*\d{4}$/, '').trim();
    const truncated = doc.splitTextToSize(shortName, Math.max(10, slotW + 2))[0] || shortName;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(n > 9 ? 6.2 : 6.9);
    doc.setTextColor(71, 85, 105);
    doc.text(truncated, cx, plotY + plotH + 4.2, { align: 'center' });
  });

  // Courbe Taux d'absence (%)
  if (linePoints.length > 1) {
    doc.setDrawColor(79, 70, 229); // Indigo 600
    doc.setLineWidth(0.65);
    for (let i = 0; i < linePoints.length - 1; i++) {
      doc.line(
        linePoints[i].cx,
        linePoints[i].cy,
        linePoints[i + 1].cx,
        linePoints[i + 1].cy
      );
    }
  }

  // Points et étiquettes taux
  linePoints.forEach((pt) => {
    doc.setFillColor(79, 70, 229);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.3);
    doc.circle(pt.cx, pt.cy, 1.15, 'FD');

    if (rows.length <= 12 && pt.rate > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(67, 56, 202);
      const labelY = Math.max(plotY + 2.5, pt.cy - 2.1);
      doc.text(`${pt.rate.toFixed(1).replace('.', ',')}%`, pt.cx, labelY, { align: 'center' });
    }
  });

  // Légende en bas de carte
  const legendY = y + height - 4.5;
  let lx = x + 22;

  doc.setFillColor(148, 163, 184);
  doc.rect(lx, legendY - 2.2, 2.6, 2.6, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text('Justifiées (½j)', lx + 4, legendY);

  lx += 36;
  doc.setFillColor(245, 158, 11);
  doc.rect(lx, legendY - 2.2, 2.6, 2.6, 'F');
  doc.text('Non justifiées (½j)', lx + 4, legendY);

  lx += 42;
  doc.setDrawColor(79, 70, 229);
  doc.setLineWidth(0.7);
  doc.line(lx, legendY - 1, lx + 4, legendY - 1);
  doc.setFillColor(79, 70, 229);
  doc.circle(lx + 2, legendY - 1, 0.9, 'F');
  doc.setTextColor(67, 56, 202);
  doc.text("Taux d'absence (%)", lx + 5.5, legendY);
}

/**
 * Dessine en vectoriel natif le graphique individuel des élèves les plus absentéistes
 * (barres groupées : Non justifiées vs Justifiées + ligne de seuil DSDEN à 4 ½j non justifiées).
 */
function drawStudentProfileChartVector(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  items: PdfStudentChartItem[],
  subtitle: string,
  showThresholdLine: boolean
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, width, height, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Profil individuel des plus absentéistes (relance famille & suivi)', x + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, x + 4, y + 10.5);

  const labelColW = 40;
  const rightMetricW = 30;
  const plotX = x + labelColW + 3;
  const plotY = y + 16;
  const plotW = width - labelColW - rightMetricW - 6;
  const rowH = 8.4;
  const plotH = items.length * rowH;

  const rawMax = Math.max(
    showThresholdLine ? 5 : 4,
    ...items.map((it) => Math.max(it.nonJustifiees, it.justifiees))
  );
  const xMax = computeNiceAxisMax(rawMax, showThresholdLine ? 8 : 4);
  const gridSteps = 4;

  // Grille verticale & axe X
  for (let i = 0; i <= gridSteps; i++) {
    const ratio = i / gridSteps;
    const gx = plotX + ratio * plotW;

    if (i === 0) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([], 0);
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.setLineDashPattern([1.2, 1.2], 0);
    }
    doc.line(gx, plotY, gx, plotY + plotH);
    doc.setLineDashPattern([], 0);

    const tickVal = Math.round((xMax * ratio) * 10) / 10;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${fmtNum(tickVal, 0)} ½j`, gx, plotY + plotH + 4, { align: 'center' });
  }

  // Barres groupées par élève (Non justifiées en haut, Justifiées en dessous)
  items.forEach((item, idx) => {
    const rowTop = plotY + idx * rowH;

    if (item.isAlert) {
      doc.setFillColor(255, 241, 242);
      doc.rect(x + 2, rowTop + 0.3, width - 4, rowH - 0.6, 'F');
    }

    // Nom élève
    doc.setFont('helvetica', item.isAlert ? 'bold' : 'normal');
    doc.setFontSize(7.4);
    if (item.isAlert) {
      doc.setTextColor(185, 28, 28);
    } else {
      doc.setTextColor(51, 65, 85);
    }
    const nameLabel = doc.splitTextToSize(item.name, labelColW - 2)[0] || item.name;
    doc.text(nameLabel, plotX - 2.5, rowTop + 5.2, { align: 'right' });

    // Barre 1 : Non justifiées (½j)
    const njW = (Math.max(0, item.nonJustifiees) / xMax) * plotW;
    if (njW > 0.15) {
      if (item.isAlert) {
        doc.setFillColor(220, 38, 38); // Rose 600 (alerte DSDEN)
      } else {
        doc.setFillColor(245, 158, 11); // Amber 500
      }
      doc.rect(plotX, rowTop + 1.4, njW, 2.7, 'F');
    }

    // Barre 2 : Justifiées (½j)
    const jW = (Math.max(0, item.justifiees) / xMax) * plotW;
    if (jW > 0.15) {
      doc.setFillColor(148, 163, 184); // Slate 400
      doc.rect(plotX, rowTop + 4.4, jW, 2.3, 'F');
    }

    // Valeurs numériques alignées à droite
    doc.setFont('helvetica', item.isAlert ? 'bold' : 'normal');
    doc.setFontSize(6.9);
    if (item.isAlert) {
      doc.setTextColor(185, 28, 28);
    } else {
      doc.setTextColor(71, 85, 105);
    }
    const summaryLabel = `${fmtNum(item.nonJustifiees)} NJ / ${fmtNum(item.justifiees)} J`;
    doc.text(summaryLabel, x + width - 4, rowTop + 5.2, { align: 'right' });
  });

  // Ligne verticale de seuil légal (4 demi-journées non justifiées / mois)
  if (showThresholdLine && MONTHLY_ALERT_THRESHOLD <= xMax) {
    const threshX = plotX + (MONTHLY_ALERT_THRESHOLD / xMax) * plotW;
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(0.55);
    doc.setLineDashPattern([1.5, 1.2], 0);
    doc.line(threshX, plotY - 1, threshX, plotY + plotH);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(220, 38, 38);
    doc.text('Seuil 4 ½j NJ', threshX, plotY - 2, { align: 'center' });
  }

  // Légende
  const legendY = y + height - 4.2;
  let lx = x + 6;

  doc.setFillColor(220, 38, 38);
  doc.rect(lx, legendY - 2.1, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(51, 65, 85);
  doc.text('Non justifiées ≥ 4 ½j/mois (DSDEN)', lx + 3.6, legendY);

  lx += 54;
  doc.setFillColor(245, 158, 11);
  doc.rect(lx, legendY - 2.1, 2.5, 2.5, 'F');
  doc.text('Non justifiées (< 4 ½j)', lx + 3.6, legendY);

  lx += 36;
  doc.setFillColor(148, 163, 184);
  doc.rect(lx, legendY - 2.1, 2.5, 2.5, 'F');
  doc.text('Justifiées', lx + 3.6, legendY);

  if (showThresholdLine) {
    lx += 20;
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(0.55);
    doc.setLineDashPattern([1.2, 1], 0);
    doc.line(lx, legendY - 1, lx + 4.5, legendY - 1);
    doc.setLineDashPattern([], 0);
    doc.setTextColor(185, 28, 28);
    doc.text('Seuil 4 ½j non just.', lx + 5.8, legendY);
  }
}

export async function exportAbsenceReportPdf({
  title,
  schoolYear,
  gradeLabel,
  teacherName,
  summary,
  rows,
  studentRows,
  alertStudents,
  alertStudentIds,
  studentChartItems,
  studentChartSubtitle,
  showMonthlyThresholdLine = true,
  includeStudentDetail = true,
}: ExportAbsencePdfParams): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 182
  let y = 0;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const safeGrade = gradeLabel && gradeLabel.trim() ? gradeLabel.trim() : 'Classe entière';
  const safeTeacher = teacherName && teacherName.trim() ? teacherName.trim() : 'Julie Carnis-Bréart';

  // --- 1. BANDEAU EN-TÊTE ---
  doc.setFillColor(67, 56, 202); // Indigo 700
  doc.rect(0, 0, pageWidth, 29, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`Bilan d'absentéisme — ${safeGrade}`, margin, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(224, 231, 255);
  doc.text(
    `${title}  ·  Du ${formatDateFr(summary.startDate)} au ${formatDateFr(summary.endDate)}`,
    margin,
    17.5
  );
  doc.text(`Enseignant(e) titulaire : ${safeTeacher}`, margin, 23.5);

  const todayLabel = `Édité le ${new Date().toLocaleDateString('fr-FR')}`;
  doc.setFontSize(8.5);
  doc.text(todayLabel, pageWidth - margin, 11, { align: 'right' });
  doc.text(`Année scolaire ${schoolYear}`, pageWidth - margin, 17.5, { align: 'right' });

  y = 35;

  // --- 2. QUATRE CARTES KPI ---
  const cardGap = 4;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cardHeight = 20;

  const kpis = [
    {
      label: 'Jours ouvrés',
      value: `${summary.workingDays} j`,
      sub: `${summary.workingHalfDays} demi-journées`,
      accent: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'Présences possibles',
      value: `${summary.possiblePresences}`,
      sub: `Effectif moy. : ${fmtNum(summary.headcount)} élèves`,
      accent: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'Absences relevées',
      value: `${fmtNum(summary.absentHalfDays)} ½j`,
      sub: `${fmtNum(summary.justifiedHalfDays)} just. · ${fmtNum(summary.unjustifiedHalfDays)} non just.`,
      accent: [15, 23, 42] as [number, number, number],
    },
    {
      label: "Taux d'absence",
      value: `${summary.absenceRate.toFixed(2).replace('.', ',')} %`,
      sub: 'Absences / Présences poss.',
      accent: (summary.absenceRate >= 10
        ? [185, 28, 28]
        : summary.absenceRate >= 5
          ? [180, 83, 9]
          : [4, 120, 87]) as [number, number, number],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const kx = margin + idx * (cardWidth + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(kx, y, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, kx + 3, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...kpi.accent);
    doc.text(kpi.value, kx + 3, y + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.sub, kx + 3, y + 17.2);
  });

  y += cardHeight + 6;

  // --- 3. SYNTHÈSE TEXTE MISE EN PAGE ---
  const resolvedAlerts = alertStudents ?? [];
  const alertCount = resolvedAlerts.length > 0 ? resolvedAlerts.length : alertStudentIds ? alertStudentIds.size : 0;

  const synthesisLines = [
    `- Classe / Niveau ciblé : ${safeGrade}  |  Enseignant(e) titulaire : ${safeTeacher}.`,
    `- Période analysée : ${title} (du ${formatDateFr(summary.startDate)} au ${formatDateFr(summary.endDate)}).`,
    `- Temps scolaire effectif : ${summary.workingDays} jours de classe, soit ${summary.workingHalfDays} demi-journées ouvrées (hors week-ends, vacances et jours fériés).`,
    `- Base de calcul : ${fmtNum(summary.headcount)} élèves en moyenne, soit ${summary.possiblePresences} présences possibles.`,
    `- Volume d'absences : ${fmtNum(summary.absentHalfDays)} demi-journées au total (${fmtNum(summary.justifiedHalfDays)} justifiées, ${fmtNum(summary.unjustifiedHalfDays)} non justifiées).`,
    `- Taux d'absence global de la classe : ${summary.absenceRate.toFixed(2).replace('.', ',')} %${
      alertCount > 0
        ? ` — ${alertCount} élève${alertCount > 1 ? 's ont' : ' a'} atteint le seuil d'alerte DSDEN (>= 4 demi-journées non justifiées sur un mois : relance famille requise).`
        : " — Aucun élève n'a atteint le seuil d'alerte DSDEN (>= 4 demi-journées non justifiées sur un mois)."
    }`,
  ];
  if (summary.isProrated) {
    synthesisLines.push(
      '- Note : la plage libre sélectionnée coupe un mois en cours ; les totaux sont proratisés au prorata des demi-journées ouvrées.'
    );
  }

  const wrappedLines: string[] = [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  synthesisLines.forEach((line) => {
    const split = doc.splitTextToSize(line, contentWidth - 8);
    wrappedLines.push(...split);
  });

  const synthBoxHeight = 10 + wrappedLines.length * 4.2;
  ensureSpace(synthBoxHeight + 4);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentWidth, synthBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Synthèse de la période', margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(51, 65, 85);
  let textY = y + 11.2;
  wrappedLines.forEach((line) => {
    doc.text(line, margin + 4, textY);
    textY += 4.2;
  });

  y += synthBoxHeight + 6;

  // --- 4. GRAPHE CLASSE (VECTORIEL NATIF) ---
  const classChartHeight = 68;
  ensureSpace(classChartHeight + 6);
  drawClassEvolutionChartVector(doc, margin, y, contentWidth, classChartHeight, rows);
  y += classChartHeight + 6;

  // --- 5. LISTE DES ÉLÈVES EN ALERTE (>= 4 ½j NON JUSTIFIÉES / MOIS) ---
  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    'Élèves ayant atteint le seuil d’alerte DSDEN (>= 4 ½j non justifiées / mois)',
    margin,
    y + 4
  );
  y += 7;

  if (resolvedAlerts.length > 0) {
    const alertCols = [
      { header: 'Élève', width: 42, align: 'left' as const },
      { header: 'Niv.', width: 14, align: 'left' as const },
      { header: 'Mois en alerte (non just.)', width: 54, align: 'left' as const },
      { header: 'Total (dont NJ)', width: 24, align: 'right' as const },
      { header: 'Taux', width: 16, align: 'right' as const },
      { header: 'Suivi requis', width: 32, align: 'right' as const },
    ];

    const drawAlertHeader = () => {
      doc.setFillColor(254, 226, 226); // Rose 100
      doc.setDrawColor(252, 165, 165); // Rose 300
      doc.setLineWidth(0.3);
      doc.rect(margin, y, contentWidth, 6.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(153, 27, 27);

      let cx = margin;
      alertCols.forEach((col) => {
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        doc.text(col.header, tx, y + 4.6, { align: col.align });
        cx += col.width;
      });
      y += 6.8;
    };

    drawAlertHeader();

    resolvedAlerts.forEach((al, idx) => {
      const monthsSummary =
        al.alertMonths.length > 0
          ? al.alertMonths
              .map((m) => `${m.monthLabel} (${fmtNum(m.unjustified)} ½j NJ)`)
              .join(', ')
          : `${al.maxMonthKey || '-'} (${fmtNum(al.maxMonthUnjustified)} ½j NJ)`;

      const wrappedMonths = doc.splitTextToSize(monthsSummary, alertCols[2].width - 4);
      const rowHeight = Math.max(6.4, 2.6 + wrappedMonths.length * 3.6);

      if (y + rowHeight > pageHeight - 16) {
        doc.addPage();
        y = 16;
        drawAlertHeader();
      }

      if (idx % 2 === 0) {
        doc.setFillColor(255, 241, 242);
      } else {
        doc.setFillColor(255, 250, 250);
      }
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
      doc.setDrawColor(254, 205, 211);
      doc.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

      const nameVal = `${al.lastName} ${al.firstName}`.trim();
      const totalVal = `${fmtNum(al.absentHalfDays)} (${fmtNum(al.unjustifiedHalfDays)} NJ)`;
      const rateVal = `${al.absenceRate.toFixed(1).replace('.', ',')} %`;

      let cx = margin;
      alertCols.forEach((col, cIdx) => {
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        if (cIdx === 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.4);
          doc.setTextColor(153, 27, 27);
          const cellText = doc.splitTextToSize(nameVal, col.width - 3)[0] || nameVal;
          doc.text(cellText, tx, y + 4.3, { align: col.align });
        } else if (cIdx === 1) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.2);
          doc.setTextColor(71, 85, 105);
          doc.text(al.grade || '-', tx, y + 4.3, { align: col.align });
        } else if (cIdx === 2) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.1);
          doc.setTextColor(51, 65, 85);
          wrappedMonths.forEach((line: string, lIdx: number) => {
            doc.text(line, tx, y + 4.2 + lIdx * 3.6, { align: col.align });
          });
        } else if (cIdx === 3) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.3);
          doc.setTextColor(30, 41, 59);
          doc.text(totalVal, tx, y + 4.3, { align: col.align });
        } else if (cIdx === 4) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.3);
          doc.setTextColor(185, 28, 28);
          doc.text(rateVal, tx, y + 4.3, { align: col.align });
        } else {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.0);
          doc.setTextColor(185, 28, 28);
          doc.text('Relance famille / DSDEN', tx, y + 4.3, { align: col.align });
        }
        cx += col.width;
      });

      y += rowHeight;
    });

    y += 6;
  } else {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, 10.5, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(6, 95, 70);
    doc.text(
      "Aucun élève n'a atteint ou dépassé 4 demi-journées d'absence non justifiées sur un même mois.",
      margin + 4,
      y + 6.5
    );
    y += 15;
  }

  // --- 6. GRAPHE PROFIL INDIVIDUEL DES PLUS ABSENTÉISTES (VECTORIEL NATIF) ---
  const chartStudents = (studentChartItems || []).slice(0, 12);
  if (chartStudents.length > 0) {
    const profileChartHeight = Math.max(46, 28 + chartStudents.length * 8.4);
    ensureSpace(profileChartHeight + 6);
    drawStudentProfileChartVector(
      doc,
      margin,
      y,
      contentWidth,
      profileChartHeight,
      chartStudents,
      studentChartSubtitle ||
        'Pic mensuel maximal par élève — relance famille et alerte DSDEN à partir de 4 ½j non justifiées',
      showMonthlyThresholdLine
    );
    y += profileChartHeight + 6;
  }

  // --- 7. TABLEAU DÉTAILLÉ DES TRANCHES ---
  if (rows.length > 0) {
    ensureSpace(22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text('Détail par mois / période', margin, y + 4);
    y += 7;

    const cols = [
      { header: 'Mois / Période', width: 38, align: 'left' as const },
      { header: 'Dates', width: 34, align: 'left' as const },
      { header: 'Jours', width: 18, align: 'right' as const },
      { header: 'Eff.', width: 12, align: 'right' as const },
      { header: 'Prés. poss.', width: 20, align: 'right' as const },
      { header: 'Abs. (½j)', width: 16, align: 'right' as const },
      { header: 'Just.', width: 14, align: 'right' as const },
      { header: 'Non just.', width: 15, align: 'right' as const },
      { header: 'Taux', width: 15, align: 'right' as const },
    ];

    const drawTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.rect(margin, y, contentWidth, 7, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(51, 65, 85);

      let cx = margin;
      cols.forEach((col) => {
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        doc.text(col.header, tx, y + 4.7, { align: col.align });
        cx += col.width;
      });
      y += 7;
    };

    drawTableHeader();

    rows.forEach((r, idx) => {
      if (y + 6.5 > pageHeight - 16) {
        doc.addPage();
        y = 16;
        drawTableHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, 6.2, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 6.2, margin + contentWidth, y + 6.2);

      const values = [
        r.label,
        `${formatDateFr(r.startDate)} - ${formatDateFr(r.endDate)}`,
        `${r.workingDays}j (${r.workingHalfDays})`,
        fmtNum(r.headcount),
        String(r.possiblePresences),
        fmtNum(r.absentHalfDays),
        fmtNum(r.justifiedHalfDays),
        fmtNum(r.unjustifiedHalfDays),
        `${r.absenceRate.toFixed(2).replace('.', ',')} %`,
      ];

      let cx = margin;
      cols.forEach((col, cIdx) => {
        if (cIdx === cols.length - 1) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(67, 56, 202);
        } else {
          doc.setFont('helvetica', cIdx === 0 ? 'bold' : 'normal');
          doc.setTextColor(30, 41, 59);
        }
        doc.setFontSize(7.4);
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        const cellText = doc.splitTextToSize(values[cIdx], col.width - 3)[0] || '';
        doc.text(cellText, tx, y + 4.3, { align: col.align });
        cx += col.width;
      });

      y += 6.2;
    });

    if (rows.length > 1) {
      if (y + 7 > pageHeight - 16) {
        doc.addPage();
        y = 16;
      }
      doc.setFillColor(238, 242, 255);
      doc.rect(margin, y, contentWidth, 6.8, 'F');
      doc.setDrawColor(199, 210, 254);
      doc.line(margin, y + 6.8, margin + contentWidth, y + 6.8);

      const totDays = rows.reduce((s, r) => s + r.workingDays, 0);
      const totHalf = rows.reduce((s, r) => s + r.workingHalfDays, 0);
      const totPossible = rows.reduce((s, r) => s + r.possiblePresences, 0);
      const totAbs = rows.reduce((s, r) => s + r.absentHalfDays, 0);
      const totJust = rows.reduce((s, r) => s + r.justifiedHalfDays, 0);
      const totUnjust = Math.max(0, totAbs - totJust);
      const totRate = totPossible > 0 ? (totAbs / totPossible) * 100 : 0;

      const totVals = [
        'TOTAL',
        `${formatDateFr(rows[0].startDate)} - ${formatDateFr(rows[rows.length - 1].endDate)}`,
        `${totDays}j (${totHalf})`,
        '-',
        String(totPossible),
        fmtNum(totAbs),
        fmtNum(totJust),
        fmtNum(totUnjust),
        `${totRate.toFixed(2).replace('.', ',')} %`,
      ];

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 27, 75);
      let cx = margin;
      cols.forEach((col, cIdx) => {
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        doc.text(totVals[cIdx], tx, y + 4.6, { align: col.align });
        cx += col.width;
      });
      y += 8;
    } else {
      y += 4;
    }
  }

  // --- 8. SUIVI INDIVIDUEL COMPLET DES ÉLÈVES (OPTIONNEL) ---
  const activeAbsentStudents = (studentRows || []).filter((s) => s.absentHalfDays > 0);
  if (includeStudentDetail && activeAbsentStudents.length > 0) {
    y += 3;
    ensureSpace(22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text(
      "Relevé individuel complet des élèves (seuil d'alerte DSDEN : >= 4 ½j non justifiées / mois)",
      margin,
      y + 4
    );
    y += 7;

    const sCols = [
      { header: 'Élève', width: 54, align: 'left' as const },
      { header: 'Niveau', width: 18, align: 'left' as const },
      { header: 'Absences (½j)', width: 22, align: 'right' as const },
      { header: 'Justifiées', width: 20, align: 'right' as const },
      { header: 'Non just.', width: 20, align: 'right' as const },
      { header: 'Taux', width: 18, align: 'right' as const },
      { header: 'Statut', width: 30, align: 'right' as const },
    ];

    const drawStudentHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.rect(margin, y, contentWidth, 6.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(51, 65, 85);
      let cx = margin;
      sCols.forEach((col) => {
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        doc.text(col.header, tx, y + 4.6, { align: col.align });
        cx += col.width;
      });
      y += 6.8;
    };

    drawStudentHeader();

    activeAbsentStudents.forEach((st) => {
      if (y + 6.2 > pageHeight - 16) {
        doc.addPage();
        y = 16;
        drawStudentHeader();
      }
      const isAlert = alertStudentIds?.has(st.studentId) ?? false;
      if (isAlert) {
        doc.setFillColor(255, 241, 242);
        doc.rect(margin, y, contentWidth, 6, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 6, margin + contentWidth, y + 6);

      const vals = [
        `${st.lastName} ${st.firstName}`.trim(),
        st.grade,
        fmtNum(st.absentHalfDays),
        fmtNum(st.justifiedHalfDays),
        fmtNum(st.unjustifiedHalfDays),
        `${st.absenceRate.toFixed(1).replace('.', ',')} %`,
        isAlert ? 'Alerte DSDEN' : 'Normal',
      ];

      let cx = margin;
      sCols.forEach((col, cIdx) => {
        if (isAlert && (cIdx === 0 || cIdx === 4 || cIdx === 5 || cIdx === 6)) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(185, 28, 28);
        } else {
          doc.setFont('helvetica', cIdx === 0 ? 'bold' : 'normal');
          doc.setTextColor(30, 41, 59);
        }
        doc.setFontSize(7.3);
        const tx = col.align === 'right' ? cx + col.width - 2 : cx + 2;
        const cellText = doc.splitTextToSize(vals[cIdx], col.width - 3)[0] || vals[cIdx];
        doc.text(cellText, tx, y + 4.2, { align: col.align });
        cx += col.width;
      });

      y += 6;
    });
  }

  // --- 9. PIED DE PAGE SUR TOUTES LES PAGES ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Suivi Élèves — ${safeGrade} (${safeTeacher}) — ${schoolYear}`,
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${p} / ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  doc.save(`Bilan_Absences_${slug || schoolYear}.pdf`);
}
