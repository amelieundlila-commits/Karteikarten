# Hierarchie der Bildschirmtypen & Ordnerstruktur

Übersicht über alle Bildschirmtypen, Unteransichten, Dialogfenster und die einheitliche Ordner-Hierarchie der **Kartei-App**:

```
Hauptbildschirm (Reiter: „Ordner“ & „Fächer“ / Fachübersicht)
  └── Unterordneransicht (rekursiv: Hauptordner → Unterordner → Endordner)
        └── Prüfungseinstellungen
              └── Prüfung (auch direkt aus der Fachübersicht erreichbar)
                    ├── Aktive Karte (Frage & Bewertung)
                    └── Prüfungsabschluss (Zusammenfassung)
```

![Hierarchie der Bildschirmtypen](./screen-hierarchy.png)

## 1. Einheitliche Ordner-Hierarchie

| Ebene | Einheitlicher Name | Bedeutung |
| --- | --- | --- |
| **Oberste Ebene** | **Hauptordner** | Ordner ohne übergeordneten Ordner (direkt auf dem Hauptbildschirm sichtbar). |
| **Zwischenebenen** | **Unterordner** | Verschachtelte Ordner innerhalb eines Hauptordners oder eines anderen Unterordners. |
| **Unterste Ebene** | **Endordner** | Unterster Ordner eines Zweiges ohne weitere Unterordner (enthält nur noch Karten). |

## 2. Bildschirmtypen und Unteransichten

| Ebene | Bildschirmtyp | Titel in der App | Beschreibung |
| --- | --- | --- | --- |
| **1. Hauptansicht** | **Hauptbildschirm** | „Kartei“ | Einstiegspunkt mit **Hauptordnern**, Archiv, globaler Suche, Lernrichtung, **Fachübersicht** (Reiter „Fächer“) und manuellem Wolken-Abgleich. |
| **2. Ordneransicht** | **Unterordneransicht** | *Ordnername* | Zeigt **Unterordner** bzw. **Endordner** und direkte Karten; öffnet bei Klick auf einen Unterordner erneut eine Unterordneransicht (rekursiv). |
| **3a. Unteransicht** | **Prüfungseinstellungen** | „Prüfung starten“ | Auswahl von Lernrichtung, Kartenfilter (Alle, Mittel & Falsch, Nur Falsch, Offen, ★ Markiert), Reihenfolge und Fragenanzahl. |
| **3b. Unteransicht** | **Prüfung** | „Frage X von Y“ | Laufende Abfrage mit Eingabefeld, Umdrehen, KI-Prüfung, einfacher Erklärung, nachsichtiger Bewertung und Einstufung (Richtig / Mittel / Falsch). |

### Zustände innerhalb der Prüfung
- **Aktive Karte:** Anzeige der aktuellen Frage, Antwortvergleich, KI-Hilfen und Bewertungsknöpfe.
- **Prüfungsabschluss:** Zusammenfassung nach Beendigung aller Fragen mit Rückkehr zur Unterordneransicht (bzw. zum Hauptbildschirm bei Start aus der Fachübersicht).

## 3. Dialogfenster

| Zugehöriger Bildschirm | Dialogfenster | Zweck |
| --- | --- | --- |
| **Hauptbildschirm** | **Ordner-Dialog** | Neuen **Hauptordner** erstellen oder bestehenden Ordner umbenennen. |
| **Hauptbildschirm** | **Einstellungs-Dialog** | Sprachen, Erscheinungsbild, Google-Konto und KI-Schlüssel verwalten. |
| **Hauptbildschirm** | **Sicherungs-Dialog** | Gesamtsicherung exportieren/importieren und Konfliktverlauf einsehen. |
| **Unterordneransicht** | **Karten-Dialog** | Neue Karteikarte anlegen oder bestehende Karte bearbeiten. |
| **Unterordneransicht** | **Verschieben-Dialog** | Karte in einen anderen Ordner verschieben. |
| **Unterordneransicht** | **Ein-/Ausgabe-Dialog** | Karten für den aktuellen Ordner importieren oder exportieren. |
| **Unterordneransicht** | **Ordner-Dialog** *(geteilt)* | Neuen **Unterordner** erstellen oder aktuellen Ordner umbenennen. |
