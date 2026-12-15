#!/usr/bin/env node

/**
 * PTE Data Pipeline - Processes PTE vocabulary data
 * Converts PTE vocabulary markdown files to structured JSON datasets
 *
 * NOTE: This script has been updated to be self-contained for Vercel builds,
 * removing dependencies on external TS files or deleted legacy code.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// ES module equivalents of __filename and __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ==========================================
// INLINED CONFIGURATION
// ==========================================
const PIPELINE_CONFIG = {
  inputDir: 'data/source/pte',
  outputDir: 'data',
  reportsDir: 'data/reports',
  outputFiles: {
    report: 'pte-processing-report.json'
  },
  registry: [
    {
      id: 'pte-sgd-vocabulary',
      input: 'pte-sgd-vocabulary.md',
      output: 'pte-sgd-vocabulary.json',
      category: 'pte-sgd-vocabulary', // Matches AppConfig category/id
      description: 'SGD Vocabulary with IPA',
      sourceType: 'pte-sgd-vocabulary-with-ipa',
      extractorType: 'PTETermsExtractor',
      inputSubdir: 'sgd', // Specify the subdirectory
      keepDuplicates: true // Keep duplicate terms if they appear in different topics
    },
    {
      id: 'pte-rl-vocabulary',
      input: 'pte-rl-vocabulary.md',
      output: 'pte-rl-vocabulary.json',
      category: 'pte-rl-vocabulary',
      description: 'RL Vocabulary with IPA',
      sourceType: 'pte-rl-vocabulary-with-ipa',
      extractorType: 'PTETermsExtractor',
      inputSubdir: 'rl',
      keepDuplicates: true
    },
    {
      id: 'pte-my-ra',
      input: 'pte-my-ra.md',
      output: 'pte-my-ra.json',
      category: 'pte-my-ra',
      description: 'My PTE Read Aloud word list',
      sourceType: 'pte-my-ra',
      extractorType: 'PTETermsExtractor',
      inputSubdir: 'ra',
      keepDuplicates: false
    },
    {
      id: 'pte-my-rs-wfd',
      input: 'pte-my-rs-wfd.md',
      output: 'pte-my-rs-wfd.json',
      category: 'pte-my-rs-wfd',
      description: 'My PTE RS and WFD word list',
      sourceType: 'pte-my-rs-wfd',
      extractorType: 'PTETermsExtractor',
      inputSubdir: 'rs-wfd',
      keepDuplicates: false
    }
  ]
};

// ==========================================
// INLINED EXTRACTORS
// ==========================================

/**
 * PTETermsExtractor - Parses PTE vocabulary markdown files
 */
class PTETermsExtractor {
  static async extract(filePath, fsModule, options = {}) {
    if (!fsModule.existsSync(filePath)) {
      throw new Error(`PTE terms file not found: ${filePath}`);
    }

    const content = fsModule.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    const terms = [];

    for (const line of lines) {
      const trimmedLine = line.trim();

      // Skip empty lines, headers, and metadata
      if (!trimmedLine ||
        trimmedLine.startsWith('#') ||
        trimmedLine.startsWith('**') ||
        trimmedLine.includes('Mastered:') ||
        trimmedLine.includes('默认排序') ||
        trimmedLine.includes('全部') ||
        trimmedLine.includes('This vocabulary booklet') ||
        trimmedLine.includes('Essential vocabulary') ||
        trimmedLine.includes('Co-words')) {
        continue;
      }

      // Extract term with IPA pronunciation data
      const termData = this.parsePTETermLine(trimmedLine, options);
      if (termData) {
        terms.push(termData);
      }
    }

    return terms;
  }

  static parsePTETermLine(line, options = {}) {
    // Match the format: number. term | /IPA/ — sounds like **PHONETIC** [| /IPA/ — sounds like **PHONETIC**]
    // Support both single pronunciation (one pipe) and dual pronunciation (two pipes)
    const match = line.match(/^\d+\.\s*(.+?)\s*\|\s*(.+?)(?:\s*\|\s*(.+))?$/);

    if (!match) {
      return null;
    }

    let [, termPart, firstPronunciation, secondPronunciation] = match;

    // Extract word type (n., v., adj., phr., etc.) if present
    let wordType = null;
    let term = termPart.trim();

    // Match word type patterns
    const wordTypeMatch = term.match(/^(n\.|v\.|adj\.|adv\.|num\.|abbr\.|prep\.|conj\.|pron\.|interj\.|phr\.|art\.|aux\.|det\.)\s+(.+)$/i);
    if (wordTypeMatch) {
      wordType = wordTypeMatch[1].toLowerCase();
      term = wordTypeMatch[2].trim();
    }

    // Parse pronunciation data
    // Format: /IPA/ — sounds like **PHONETIC**  OR just /IPA/
    const parsePronunciation = (text) => {
      if (!text) return null;

      // Try full format with phonetic spelling
      const fullMatch = text.match(/^\/(.+?)\/\s*—\s*(?:sounds\s+like\s+)?\*\*(.+?)\*\*/);
      if (fullMatch) {
        return {
          ipa: fullMatch[1].trim(),
          phonetic: fullMatch[2].trim()
        };
      }

      // Try IPA-only format
      const ipaMatch = text.match(/^\/(.+?)\/?\s*$/); // Allow optional trailing slash
      if (ipaMatch) {
        return {
          ipa: ipaMatch[1].trim(),
          phonetic: '' // No phonetic spelling available
        };
      }

      return null;
    };

    const firstData = parsePronunciation(firstPronunciation);
    const secondData = parsePronunciation(secondPronunciation);

    if (!firstData) {
      return null;
    }

    // If we have two pronunciations, assume British | American
    // If we have only one, use it for both or default to British
    const britishData = firstData;
    const americanData = secondData || firstData;

    // Create initial result object with extracted data
    const extractedData = {
      english: term,
      pronunciation: {
        british: {
          ipa: britishData.ipa,
          phonetic: britishData.phonetic
        },
        american: {
          ipa: americanData.ipa,
          phonetic: americanData.phonetic
        }
      },
      difficulty: this.inferDifficulty(term),
      category: options.category || 'pte-vocabulary',
      source: options.source || 'pte-vocabulary-with-ipa'
    };

    if (wordType) {
      extractedData.wordType = wordType;
    }

    return extractedData;
  }

  static inferDifficulty(word) {
    if (!word) return 'normal';
    if (word.length <= 5) return 'easy';
    if (word.length <= 9) return 'normal';
    return 'hard';
  }
}

/**
 * PTEPronunciationTableExtractor - Parses simple markdown pronunciation tables.
 *
 * Source format:
 *   | Term from the official project document | IPA | Sounds like |
 *   |---|---|---|
 *   | Evaluation | /.../ | ih-val-yoo-**AY**-shuhn |
 */
class PTEPronunciationTableExtractor {
  static async extract(filePath, fsModule, options = {}) {
    if (!fsModule.existsSync(filePath)) {
      throw new Error(`PTE pronunciation table file not found: ${filePath}`);
    }

    const content = fsModule.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    const terms = [];

    for (const line of lines) {
      const termData = this.parseTableRow(line.trim(), options);
      if (termData) {
        terms.push(termData);
      }
    }

    return terms;
  }

  static parseTableRow(line, options = {}) {
    if (!line.startsWith('|') || !line.endsWith('|')) {
      return null;
    }

    const cells = line
      .slice(1, -1)
      .split('|')
      .map(cell => cell.trim());

    if (cells.length < 3) {
      return null;
    }

    const [termCell, ipaCell, phoneticCell] = cells;

    if (
      !termCell ||
      !ipaCell ||
      !phoneticCell ||
      /^-+$/.test(termCell) ||
      termCell.toLowerCase().includes('term from the official project document') ||
      (termCell.toLowerCase() === 'term' && ipaCell.toLowerCase() === 'ipa')
    ) {
      return null;
    }

    const english = termCell.replace(/\s+/g, ' ').trim();
    const ipa = ipaCell.replace(/^\/|\/$/g, '').trim();
    const phonetic = phoneticCell.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

    if (!english || !ipa || !phonetic) {
      return null;
    }

    return {
      english,
      pronunciation: {
        british: {
          ipa,
          phonetic
        },
        american: {
          ipa,
          phonetic
        }
      },
      difficulty: PTETermsExtractor.inferDifficulty(english),
      category: options.category || 'pte-vocabulary',
      source: options.source || 'pte-pronunciation-table'
    };
  }
}

const ESSAY_B1_TERMS_SOURCE_FILE = 'pte-essay-b1-examples-vocabulary-with-ipa.md';
// Only Example headings open an essay topic. The captured groups are the
// example number and its title.
const ESSAY_B1_EXAMPLE_HEADING_PATTERN = /^##\s+Example\s+(\d+)\s*:\s*(.+?)\s*$/;
const ESSAY_B1_OTHER_HEADING_PATTERN = /^##\s+/;
// A term line is a numbered list entry whose term is the first bold span.
const ESSAY_B1_TERM_LINE_PATTERN = /^(\d+)\.\s+\*\*(.+?)\*\*/;
// One topic is typed as a single line, so its terms are joined with this.
const ESSAY_B1_TERMS_SEPARATOR = ', ';

/**
 * Parses the essay B1 fill in terms source, which groups numbered terms under
 * one heading per essay example:
 *
 *   ## Example 1: Employee Decision Making
 *   1. **employee participation in decision-making** | /IPA/ (sounds like) **respelling**
 *
 * Every term in the source becomes one typing target, in source order, with no
 * deduplication and no rewriting of the term text. The example heading travels
 * with each term as displayed context, and the IPA plus respelling are kept in
 * metadata rather than discarded, since the same source also feeds a
 * pronunciation vocabulary book.
 */
class EssayB1TermsMarkdownExtractor {
  static extract(filePath, fsModule, sourceSet) {
    if (!fsModule.existsSync(filePath)) {
      throw new Error(`Essay B1 terms source file not found: ${filePath}`);
    }

    const content = fsModule.readFileSync(filePath, 'utf-8');
    const topicsByNumber = new Map();
    let currentTopic = null;

    for (const line of content.split('\n')) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;

      const headingMatch = trimmedLine.match(ESSAY_B1_EXAMPLE_HEADING_PATTERN);
      if (headingMatch) {
        const exampleNumber = Number(headingMatch[1]);
        // One topic number can carry more than one heading block in this
        // source, so terms accumulate onto the topic rather than starting a
        // second one. This is what makes the topic count the number of
        // distinct essays rather than the number of headings.
        if (!topicsByNumber.has(exampleNumber)) {
          topicsByNumber.set(exampleNumber, {
            exampleNumber,
            exampleTitle: headingMatch[2],
            terms: [],
            sourceSet,
          });
        }
        currentTopic = topicsByNumber.get(exampleNumber);
        continue;
      }

      // Any other level two section closes the current topic. The trailing
      // Summary Statistics and How to Use sections hold numbered lines that
      // are prose, not terms, and must not be collected.
      if (ESSAY_B1_OTHER_HEADING_PATTERN.test(trimmedLine)) {
        currentTopic = null;
        continue;
      }

      if (!currentTopic) continue;

      const termMatch = trimmedLine.match(ESSAY_B1_TERM_LINE_PATTERN);
      if (!termMatch) continue;

      const term = termMatch[2].trim();
      if (term) currentTopic.terms.push(term);
    }

    return [...topicsByNumber.values()].sort(
      (left, right) => left.exampleNumber - right.exampleNumber
    );
  }
}

// Topic grouped vocabulary sources that also feed exact text typing drills.
// Each topic becomes one typing item whose target is its terms on one line.
const TOPIC_TERMS_TASKS = [
  {
    id: 'sst-terms',
    label: 'SST',
    inputSubdir: 'vocabs',
    sourceFile: 'pte-sst-complete-with-ipa.md',
    output: 'pte-sst-terms-dataset.json',
  },
  {
    id: 'rl-terms',
    label: 'RL',
    inputSubdir: 'rl',
    sourceFile: 'pte-rl-vocabulary.md',
    output: 'pte-rl-terms-dataset.json',
  },
];
// "## Topic 12: Market Economy 市场经济" (SST) or "## Flipping a Coin" (RL).
const TOPIC_HEADING_PATTERN = /^##\s+(?:Topic\s+\d+\s*:\s*)?(.+?)\s*$/;
// "12. the term | /IPA/ ...": the term is everything before the first pipe.
const TOPIC_TERM_LINE_PATTERN = /^\d+\.\s+(.+?)\s+\|/;

/**
 * Parses a vocabulary source that groups numbered terms under one level two
 * heading per topic, keeping source order and every term. Lines commented out
 * with <!-- --> start with the marker, so they match neither pattern and drop
 * out; headings with no terms (such as a template section) are left out.
 */
class TopicTermsMarkdownExtractor {
  static extract(filePath, fsModule) {
    if (!fsModule.existsSync(filePath)) {
      throw new Error(`Topic terms source file not found: ${filePath}`);
    }

    const topics = [];
    let currentTopic = null;

    for (const line of fsModule.readFileSync(filePath, 'utf-8').split('\n')) {
      const trimmedLine = line.trim();

      const headingMatch = trimmedLine.match(TOPIC_HEADING_PATTERN);
      if (headingMatch) {
        currentTopic = { title: headingMatch[1], terms: [] };
        topics.push(currentTopic);
        continue;
      }

      const termMatch = currentTopic && trimmedLine.match(TOPIC_TERM_LINE_PATTERN);
      if (termMatch) currentTopic.terms.push(termMatch[1].trim());
    }

    return topics.filter((topic) => topic.terms.length > 0);
  }
}

/** Stable, URL safe item id from a topic title, so progress survives reordering. */
function slugifyTopicTitle(title) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'topic';
}

// ==========================================
// PIPELINE CLASS
// ==========================================

class PTEDataPipeline {
  constructor(config = {}) {
    // Use provided config or fall back to inlined config
    this.config = {
      inputDir: config.inputDir || path.join(__dirname, '..', PIPELINE_CONFIG.inputDir),
      outputDir: config.outputDir || path.join(__dirname, '..', PIPELINE_CONFIG.outputDir),
      reportsDir: config.reportsDir || path.join(__dirname, '..', PIPELINE_CONFIG.reportsDir),
      dataSources: config.dataSources || PIPELINE_CONFIG.dataSources,
      outputFiles: config.outputFiles || PIPELINE_CONFIG.outputFiles,
      registry: config.registry || PIPELINE_CONFIG.registry || []
    };
    this.results = new Map();
    this.stats = {
      totalProcessed: 0,
      totalErrors: 0,
      startTime: new Date()
    };
  }

  async run() {
    console.log('🚀 Starting PTE Data Pipeline...\n');
    console.log(`📁 Input directory: ${this.config.inputDir}`);
    console.log(`📁 Output directory: ${this.config.outputDir}\n`);

    try {
      // Stage 1: Generate datasets
      await this.generatePTEDatasets();

      // Stage 2.7: Generate Essay B1 terms typing dataset
      await this.generateEssayB1TermsDataset();

      // Stage 2.8: Generate SST and RL topic terms typing datasets
      for (const task of TOPIC_TERMS_TASKS) {
        this.generateTopicTermsDataset(task);
      }

      // Stage 3: Report
      this.generateReport();

      console.log('\n✅ PTE Data Pipeline completed successfully!');
    } catch (error) {
      console.error('\n❌ PTE Data Pipeline failed:', error.message);
      console.error(error);
      process.exit(1);
    }
  }

  /**
   * Generate the essay B1 terms typing dataset. One item is one essay topic,
   * and its typing target is that topic's terms joined onto a single line, so
   * the item count is the number of distinct essays and not the term count.
   */
  async generateEssayB1TermsDataset() {
    console.log('\n📝 STAGE 2.7: Generating Essay B1 Terms Dataset');

    const vocabsDir = path.join(this.config.inputDir, 'vocabs');
    const filePath = path.join(vocabsDir, ESSAY_B1_TERMS_SOURCE_FILE);
    const sourceSet = ESSAY_B1_TERMS_SOURCE_FILE.replace(/\.md$/, '');
    let topics = [];

    try {
      topics = EssayB1TermsMarkdownExtractor.extract(filePath, fs, sourceSet);
      const termTotal = topics.reduce((sum, topic) => sum + topic.terms.length, 0);
      console.log(`   🔄 Parsed ${topics.length} topics and ${termTotal} terms from ${ESSAY_B1_TERMS_SOURCE_FILE}`);
    } catch (e) {
      console.warn(`   ⚠️  Failed to parse ${ESSAY_B1_TERMS_SOURCE_FILE}: ${e.message}`);
    }

    const items = topics.map((topic) => {
      const target = topic.terms.join(ESSAY_B1_TERMS_SEPARATOR);
      return {
        id: `essay-b1-terms-${topic.exampleNumber}`,
        title: `Example ${topic.exampleNumber}: ${topic.exampleTitle}`,
        passage: topic.exampleTitle,
        answer: target,
        wordCount: target.split(/\s+/).filter(Boolean).length,
        sourceSet: topic.sourceSet,
        metadata: {
          difficulty: 'normal',
          category: 'pte-essay-b1-terms',
          source: 'pte-essay-b1-terms',
          tags: ['essay-b1-terms', 'answer-typing', 'monkeytype'],
          exampleNumber: topic.exampleNumber,
          exampleTitle: topic.exampleTitle,
          termCount: topic.terms.length,
        },
      };
    });

    const dataset = {
      metadata: {
        generated: new Date().toISOString(),
        source: 'pte-essay-b1-terms',
        description: 'Essay B1 fill in term typing practice targets, one topic per item',
        totalTopics: items.length,
        totalTerms: topics.reduce((sum, topic) => sum + topic.terms.length, 0),
        version: '2.0',
      },
      items,
    };

    this.saveDataset('pte-essay-b1-terms-dataset.json', dataset);
    console.log(`\n📊 Stage 2.7 Summary: Generated ${items.length} essay B1 topic items\n`);
  }

  /**
   * Generate a topic terms typing dataset (SST, RL). One item is one topic,
   * typed as that topic's terms joined onto a single line.
   */
  generateTopicTermsDataset(task) {
    console.log(`\n📝 STAGE 2.8: Generating ${task.label} Terms Dataset`);

    const filePath = path.join(this.config.inputDir, task.inputSubdir, task.sourceFile);
    const topics = TopicTermsMarkdownExtractor.extract(filePath, fs);
    const sourceSet = task.sourceFile.replace(/\.md$/, '');
    const usedIds = new Set();

    const items = topics.map((topic, index) => {
      const baseId = `${task.id}-${slugifyTopicTitle(topic.title)}`;
      let id = baseId;
      for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${baseId}-${suffix}`;
      usedIds.add(id);

      const target = topic.terms.join(ESSAY_B1_TERMS_SEPARATOR);
      return {
        id,
        title: `${task.label} ${index + 1}: ${topic.title}`,
        passage: topic.title,
        answer: target,
        wordCount: target.split(/\s+/).filter(Boolean).length,
        sourceSet,
        metadata: {
          difficulty: 'normal',
          category: `pte-${task.id}`,
          source: `pte-${task.id}`,
          tags: [task.id, 'answer-typing', 'monkeytype'],
          topicNumber: index + 1,
          topicTitle: topic.title,
          termCount: topic.terms.length,
        },
      };
    });

    const totalTerms = topics.reduce((sum, topic) => sum + topic.terms.length, 0);
    this.saveDataset(task.output, {
      metadata: {
        generated: new Date().toISOString(),
        source: `pte-${task.id}`,
        description: `${task.label} term typing practice targets, one topic per item`,
        totalTopics: items.length,
        totalTerms,
        version: '1.0',
      },
      items,
    });
    console.log(`   📊 Generated ${items.length} ${task.label} topic items with ${totalTerms} terms`);
  }

  /**
   * Generate PTE datasets
   */
  async generatePTEDatasets() {
    console.log('📦 STAGE 2: Generating PTE Datasets');

    // Auto-discover vocabulary books
    const discoveredBooks = await this.discoverVocabularyBooks();
    console.log(`   🔎 Discovered ${discoveredBooks.length} vocabulary books`);

    // Merge discovered books with existing registry (avoiding duplicates by ID)
    const existingIds = new Set((this.config.registry || []).map(r => r.id));
    const registry = [
      ...(this.config.registry || []),
      ...discoveredBooks.filter(book => !existingIds.has(book.id))
    ].filter(Boolean);

    if (registry.length > 0) {
      for (const entry of registry) {
        try {
          // Support vocabulary and table vocabulary extractors
          const supportedExtractors = new Set([
            'PTETermsExtractor',
            'PTEPronunciationTableExtractor',
          ]);
          if (!supportedExtractors.has(entry.extractorType)) {
            console.log(`   ℹ️ Skipping ${entry.id} (extractor ${entry.extractorType} not supported in build script)`);
            continue;
          }

          const inputSubdir = entry.inputSubdir || this.config.dataSources.subdirectory;
          const inputPath = path.join(this.config.inputDir, inputSubdir, entry.input);

          console.log(`   🔄 Processing ${entry.id} using ${entry.extractorType}...`);

          let terms = [];
          try {
            if (entry.extractorType === 'PTEPronunciationTableExtractor') {
              terms = await PTEPronunciationTableExtractor.extract(inputPath, fs, {
                category: entry.category,
                source: entry.sourceType
              });
            } else {
              terms = await PTETermsExtractor.extract(inputPath, fs, {
                category: entry.category,
                source: entry.sourceType
              });
            }
          } catch (e) {
            console.warn(`   ⚠️  Failed to extract ${entry.id}: ${e.message}`);
            continue;
          }

          // Skip de-duplication for files that need to keep duplicates (like template vocab for practice flow)
          const keepDuplicates = entry.id.includes('di-natural-template') || entry.keepDuplicates;
          const processedTerms = keepDuplicates ? terms : this.removeDuplicates(terms);
          const dataset = {
            metadata: {
              generated: new Date().toISOString(),
              totalTerms: processedTerms.length,
              source: entry.sourceType,
              description: entry.description,
              version: '1.0',
              categories: [entry.category],
              hasIPA: true,
              keepDuplicates: keepDuplicates
            },
            vocabulary: processedTerms
          };

          this.saveDataset(entry.output, dataset);
        } catch (e) {
          console.warn(`   ⚠️  Skipped dataset ${entry.id}: ${e.message}`);
        }
      }
    }

    console.log(`\n📊 Stage 2 Summary: Generated PTE datasets\n`);
  }

  /**
   * Discover vocabulary books from source directory
   */
  async discoverVocabularyBooks() {
    const vocabsDir = path.join(this.config.inputDir, 'vocabs');

    if (!fs.existsSync(vocabsDir)) {
      console.warn(`   ⚠️ Vocabs directory not found: ${vocabsDir}`);
      return [];
    }

    try {
      const files = fs.readdirSync(vocabsDir);
      return files
        .filter(file => file.endsWith('.md') && !file.startsWith('help-'))
        .map(file => {
          // Generate ID from filename (remove -with-ipa.md or .md)
          const id = file
            .replace('-with-ipa.md', '')
            .replace('.md', '');

          // Files that should keep duplicates (e.g., DI vocabulary that matches example images order)
          const filesWithDuplicates = [
            'pte-di-difficult-words',
            'pte-di-easy-phrases',
            'pte-essay-b1-examples-vocabulary',
            'pte-essay-b1-examples-vocabulary-24',
            'pte-essay-90plus-filled-terms',
            'pte-essay-topic-paraphrase-vocabulary'
          ];

          return {
            id: id,
            input: file,
            output: `${id}.json`,
            category: id, // Use ID as category so it shows up in UI
            description: `Auto-discovered vocabulary book: ${id}`,
            sourceType: id,
            dataType: 'vocabulary',
            extractorType: 'PTETermsExtractor',
            inputSubdir: 'vocabs',
            keepDuplicates: filesWithDuplicates.includes(id)
          };
        });
    } catch (error) {
      console.error(`   ❌ Error discovering books: ${error.message}`);
      return [];
    }
  }

  /**
   * Save dataset to file
   */
  saveDataset(filename, dataset) {
    const outputPath = path.join(this.config.outputDir, 'processed', filename);

    // Ensure output directory exists
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    fs.writeFileSync(outputPath, JSON.stringify(dataset, null, 2));

    const count = dataset.vocabulary ? dataset.vocabulary.length : (dataset.items ? dataset.items.length : 0);
    this.stats.totalProcessed += count;
    console.log(`   ✅ Saved ${count} items to ${filename}`);
  }



  /**
   * Remove duplicate terms
   */
  removeDuplicates(terms) {
    const seen = new Set();
    const uniqueTerms = [];

    for (const term of terms) {
      const key = term.english.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        uniqueTerms.push(term);
      }
    }

    return uniqueTerms;
  }

  /**
   * Generate processing report
   */
  generateReport() {
    if (!fs.existsSync(this.config.reportsDir)) {
      fs.mkdirSync(this.config.reportsDir, { recursive: true });
    }

    const report = {
      timestamp: new Date().toISOString(),
      stats: this.stats,
      status: this.stats.totalErrors === 0 ? 'success' : 'partial_success'
    };

    const reportPath = path.join(this.config.reportsDir, this.config.outputFiles.report);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`\n📑 Processing report saved to ${reportPath}`);
  }
}

// Run pipeline if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const pipeline = new PTEDataPipeline();
  pipeline.run().catch(error => {
    console.error('❌ PTE Data Pipeline failed:', error);
    process.exit(1);
  });
}

export {
  PTEDataPipeline,
  PTEPronunciationTableExtractor,
  EssayB1TermsMarkdownExtractor,
  ESSAY_B1_TERMS_SOURCE_FILE,
  TopicTermsMarkdownExtractor,
  TOPIC_TERMS_TASKS,
};
export default PTEDataPipeline;
