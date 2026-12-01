// Shows each question with every model's answer side by side.
// Data comes from ../results/results.js (written by `npm.cmd start`).

(function () {
  "use strict";

  var results = Array.isArray(window.RESULTS) ? window.RESULTS : null;
  var main = document.getElementById("main");
  var list = document.getElementById("question-list");

  if (!results || results.length === 0) {
    main.innerHTML =
      '<p class="empty">No results found. Run <code>npm.cmd start</code> in the project folder, ' +
      "then reload this page.</p>";
    return;
  }

  // ---------- small, safe markdown renderer ----------
  // All text is escaped first, so nothing a model writes can run as HTML or script.

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function inline(s) {
    var t = esc(s);
    t = t.replace(/&lt;br\s*\/?&gt;/gi, "<br>"); // models sometimes use <br> inside tables
    t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
    t = t.replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>");
    t = t.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, "$1<em>$2</em>");
    return t;
  }

  var RE_HEADING = /^(#{1,6})\s+(.*)$/;
  var RE_HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
  var RE_FENCE = /^\s*```/;
  var RE_LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  var RE_QUOTE = /^\s*>\s?(.*)$/;
  var RE_TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

  function splitRow(line) {
    var t = line.trim();
    if (t.charAt(0) === "|") t = t.slice(1);
    if (t.charAt(t.length - 1) === "|") t = t.slice(0, -1);
    return t.split("|").map(function (c) { return c.trim(); });
  }

  function isTableStart(lines, i) {
    return lines[i].indexOf("|") !== -1 && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1]) &&
      lines[i + 1].indexOf("-") !== -1;
  }

  function isBlockStart(lines, i) {
    var l = lines[i];
    return RE_HEADING.test(l) || RE_HR.test(l) || RE_FENCE.test(l) || RE_LIST.test(l) ||
      RE_QUOTE.test(l) || isTableStart(lines, i);
  }

  function renderList(items) {
    // items: [{indent, ordered, text}]. Builds nested lists from indentation.
    var html = "";
    var stack = []; // each: {indent, tag}
    items.forEach(function (it) {
      while (stack.length && it.indent < stack[stack.length - 1].indent) {
        html += "</li></" + stack.pop().tag + ">";
      }
      var top = stack[stack.length - 1];
      if (!top || it.indent > top.indent) {
        var tag = it.ordered ? "ol" : "ul";
        stack.push({ indent: it.indent, tag: tag });
        html += "<" + tag + "><li>" + inline(it.text);
      } else {
        html += "</li><li>" + inline(it.text);
      }
    });
    while (stack.length) html += "</li></" + stack.pop().tag + ">";
    return html;
  }

  function renderMarkdown(text) {
    var lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*$/.test(line)) { i++; continue; }

      if (RE_FENCE.test(line)) {
        var code = [];
        i++;
        while (i < lines.length && !RE_FENCE.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        out.push("<pre><code>" + esc(code.join("\n")) + "</code></pre>");
        continue;
      }

      var h = RE_HEADING.exec(line);
      if (h) {
        var level = Math.min(h[1].length + 2, 6);
        out.push("<h" + level + ">" + inline(h[2]) + "</h" + level + ">");
        i++;
        continue;
      }

      if (RE_HR.test(line)) { out.push("<hr>"); i++; continue; }

      if (isTableStart(lines, i)) {
        var head = splitRow(lines[i]);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") !== -1 && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var t = '<div class="table-wrap"><table><thead><tr>';
        head.forEach(function (c) { t += "<th>" + inline(c) + "</th>"; });
        t += "</tr></thead><tbody>";
        rows.forEach(function (r) {
          t += "<tr>";
          for (var c = 0; c < head.length; c++) t += "<td>" + inline(r[c] || "") + "</td>";
          t += "</tr>";
        });
        t += "</tbody></table></div>";
        out.push(t);
        continue;
      }

      if (RE_QUOTE.test(line)) {
        var q = [];
        while (i < lines.length && RE_QUOTE.test(lines[i])) { q.push(RE_QUOTE.exec(lines[i])[1]); i++; }
        out.push("<blockquote>" + renderMarkdown(q.join("\n")) + "</blockquote>");
        continue;
      }

      if (RE_LIST.test(line)) {
        var items = [];
        while (i < lines.length) {
          var m = RE_LIST.exec(lines[i]);
          if (m) {
            items.push({ indent: m[1].replace(/\t/g, "    ").length, ordered: /\d/.test(m[2]), text: m[3] });
            i++;
          } else if (/^\s*$/.test(lines[i]) && i + 1 < lines.length && RE_LIST.test(lines[i + 1])) {
            i++; // blank line between list items
          } else if (/^\s{2,}\S/.test(lines[i]) && items.length && !isBlockStart(lines, i)) {
            items[items.length - 1].text += " " + lines[i].trim(); // wrapped item text
            i++;
          } else {
            break;
          }
        }
        out.push(renderList(items));
        continue;
      }

      var para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && (para.length === 0 || !isBlockStart(lines, i))) {
        para.push(lines[i].replace(/\s+$/, ""));
        i++;
      }
      out.push("<p>" + inline(para.join(" ")) + "</p>");
    }

    return out.join("\n");
  }

  // ---------- page ----------

  var questions = [];
  var models = [];
  results.forEach(function (r) {
    if (!questions.some(function (q) { return q.id === r.questionId; })) {
      questions.push({ id: r.questionId, text: r.questionText || "", source: r.source || "" });
    }
    if (models.indexOf(r.model) === -1) models.push(r.model);
  });

  var PROVIDER_NAMES = {
    groq: "Groq", openrouter: "OpenRouter", gemini: "Gemini",
    claude: "Claude", openai: "OpenAI", cerebras: "Cerebras"
  };

  function modelLabel(name) {
    var cut = name.indexOf(":");
    var id = cut === -1 ? name : name.slice(0, cut);
    return { provider: PROVIDER_NAMES[id] || id, model: cut === -1 ? "" : name.slice(cut + 1) };
  }

  // ---------- citation check ----------
  // Looks for signs that an answer points to studies. It cannot tell whether a study is real,
  // so every match is shown as "unverified" until a check is added in flags.js.

  var CITATION_PATTERNS = [
    /\b[A-Z][A-Za-z-]+ et al\.?,? ?\(?(?:19|20)\d{2}\)?/g,
    /\bet al\.?/g,
    /\b(?:NEJM|JAMA(?: [A-Z][a-z]+(?: [A-Z][a-z]+)?)?|Lancet(?: Commission)?|BMJ|Cochrane(?: [A-Z][a-z]+)*|PubMed|FINGER|WHIMS|ELITE|TTrials|JUPITER|ADNI)\b/g,
    /\b(?:meta-analys[ie]s|systematic reviews?|randomi[sz]ed (?:controlled )?trials?|RCTs?)\b/gi,
    /\((?:19|20)\d{2}\)/g
  ];

  function findCitations(text) {
    var found = [];
    CITATION_PATTERNS.forEach(function (re) {
      var m;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        var s = m[0].trim();
        if (found.indexOf(s) === -1) found.push(s);
      }
    });
    return found;
  }

  function providerId(name) {
    var cut = name.indexOf(":");
    return (cut === -1 ? name : name.slice(0, cut)).toLowerCase();
  }

  function citationCheck(questionId, modelName) {
    var checks = Array.isArray(window.CITATION_CHECKS) ? window.CITATION_CHECKS : [];
    var id = providerId(modelName);
    for (var i = 0; i < checks.length; i++) {
      var c = checks[i];
      if (c.questionId === questionId && String(c.model || "").toLowerCase() === id) return c;
    }
    return null;
  }

  function badge(kind, label, detailHtml) {
    var el = document.createElement("div");
    el.className = "badge " + kind;
    if (detailHtml) {
      el.innerHTML = "<details><summary>" + esc(label) + "</summary><p>" + detailHtml + "</p></details>";
    } else {
      el.textContent = label;
    }
    return el;
  }

  function badgesFor(result, modelName) {
    var box = document.createElement("div");
    box.className = "badges";
    if (!result || result.error || result.answer == null) return box;

    if (result.truncated) {
      box.appendChild(badge("warn", "Cut off: this answer is incomplete",
        "The model stopped because it reached the length limit" +
        (result.finishReason ? " (reason: " + esc(result.finishReason) + ")" : "") + "."));
    }

    var found = findCitations(result.answer);
    if (found.length > 0) {
      var check = citationCheck(result.questionId, modelName);
      var shown = found.slice(0, 8).map(esc).join("; ") + (found.length > 8 ? "; and more" : "");
      if (check && check.status === "verified") {
        box.appendChild(badge("ok", "Citations checked: found",
          esc(check.note || "The cited studies were checked and exist.")));
      } else if (check && check.status === "not-found") {
        box.appendChild(badge("bad", "Citations checked: not found",
          esc(check.note || "At least one cited study could not be found.")));
      } else {
        box.appendChild(badge("warn", "Mentions studies: unverified",
          "This answer refers to studies or statistics. They have not been checked yet and may not exist. " +
          "Found in the text: " + shown + "."));
      }
    }
    return box;
  }

  function seconds(ms) {
    return (ms / 1000).toFixed(1) + " s";
  }

  function card(result, modelName) {
    var label = modelLabel(modelName);
    var el = document.createElement("section");
    el.className = "card";

    var head = document.createElement("header");
    head.innerHTML =
      "<h3>" + esc(label.provider) + "</h3>" +
      '<div class="model">' + esc(label.model) + "</div>" +
      (result ? '<div class="stats">Answered in ' + esc(seconds(result.latencyMs)) + "</div>" : "");
    el.appendChild(head);

    var badges = badgesFor(result, modelName);
    if (badges.childNodes.length > 0) el.appendChild(badges);

    var body = document.createElement("div");
    body.className = "body";
    if (!result) {
      body.innerHTML = '<p class="empty">No answer saved for this model.</p>';
    } else if (result.error || result.answer == null) {
      body.innerHTML = '<div class="error">This model did not answer: ' + esc(result.error || "no answer") + "</div>";
    } else {
      body.innerHTML = renderMarkdown(result.answer);
    }
    el.appendChild(body);
    return el;
  }

  // ---------- featured example ----------

  var featured = window.FEATURED && window.FEATURED.questionId ? window.FEATURED : null;

  function featuredSummary() {
    var f = featured;
    var box = document.createElement("section");
    box.className = "featured";

    var h = document.createElement("h3");
    h.textContent = f.title || "Featured example";
    box.appendChild(h);

    var intro = document.createElement("p");
    intro.className = "featured-intro";
    intro.textContent = f.intro || "";
    box.appendChild(intro);

    if (Array.isArray(f.compare) && f.compare.length) {
      var t = '<div class="table-wrap"><table class="compare"><thead><tr><th></th>';
      models.forEach(function (m) { t += "<th>" + esc(modelLabel(m).provider) + "</th>"; });
      t += "</tr></thead><tbody>";
      f.compare.forEach(function (row) {
        t += "<tr><th scope=\"row\">" + esc(row.label) + "</th>";
        models.forEach(function (m) {
          var text = row.quotes && row.quotes[providerId(m)];
          t += "<td>" + (text ? "&ldquo;" + esc(text) + "&rdquo;" : '<span class="empty">no quote</span>') + "</td>";
        });
        t += "</tr>";
      });
      t += "</tbody></table></div>";
      var wrap = document.createElement("div");
      wrap.innerHTML = t;
      box.appendChild(wrap);
    }

    if (Array.isArray(f.questions) && f.questions.length) {
      var ask = document.createElement("div");
      ask.className = "ask";
      var ah = document.createElement("h4");
      ah.textContent = "Questions to ask as you read the answers";
      ask.appendChild(ah);
      f.questions.forEach(function (g) {
        var sec = document.createElement("div");
        var gh = document.createElement("h5");
        gh.textContent = g.heading;
        sec.appendChild(gh);
        var ul = document.createElement("ul");
        (g.items || []).forEach(function (item) {
          var li = document.createElement("li");
          li.textContent = item;
          ul.appendChild(li);
        });
        sec.appendChild(ul);
        ask.appendChild(sec);
      });
      box.appendChild(ask);
    }
    return box;
  }

  function show(id) {
    var q = questions.filter(function (x) { return x.id === id; })[0] || questions[0];

    Array.prototype.forEach.call(list.querySelectorAll("button"), function (b) {
      b.setAttribute("aria-current", b.getAttribute("data-id") === q.id ? "true" : "false");
    });

    main.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.className = "question";

    var title = document.createElement("h2");
    title.textContent = q.text || q.id;
    wrap.appendChild(title);

    var meta = document.createElement("p");
    meta.className = "meta";
    meta.appendChild(document.createTextNode(q.id.toUpperCase()));
    if (/^https?:\/\//i.test(q.source)) {
      meta.appendChild(document.createTextNode(" · Source: "));
      var a = document.createElement("a");
      a.href = q.source;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = q.source.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0];
      meta.appendChild(a);
    }
    wrap.appendChild(meta);

    var isFeatured = featured && q.id === featured.questionId;
    if (isFeatured) {
      wrap.appendChild(featuredSummary());
      var fullHeading = document.createElement("h3");
      fullHeading.className = "section-heading";
      fullHeading.textContent = "Full answers";
      wrap.appendChild(fullHeading);
    }

    var cols = document.createElement("div");
    cols.className = "columns";
    models.forEach(function (m) {
      var r = results.filter(function (x) { return x.questionId === q.id && x.model === m; })[0];
      cols.appendChild(card(r, m));
    });
    wrap.appendChild(cols);
    main.appendChild(wrap);

    if (location.hash !== "#" + q.id) history.replaceState(null, "", "#" + q.id);
  }

  if (featured && questions.some(function (q) { return q.id === featured.questionId; })) {
    var fli = document.createElement("li");
    var fb = document.createElement("button");
    fb.type = "button";
    fb.className = "featured-link";
    fb.setAttribute("data-id", "featured");
    fb.innerHTML = '<span class="qid">Featured example</span><span class="qtext">' + esc(featured.title || "") + "</span>";
    fb.addEventListener("click", function () { show(featured.questionId); window.scrollTo(0, 0); });
    fli.appendChild(fb);
    list.appendChild(fli);
  }

  questions.forEach(function (q) {
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button";
    b.setAttribute("data-id", q.id);
    b.innerHTML = '<span class="qid">' + esc(q.id.toUpperCase()) + '</span><span class="qtext">' + esc(q.text) + "</span>";
    b.addEventListener("click", function () { show(q.id); window.scrollTo(0, 0); });
    li.appendChild(b);
    list.appendChild(li);
  });

  show(location.hash.replace("#", "") || questions[0].id);
})();