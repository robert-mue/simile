// The Simile engine as JavaScript sees it: a few C calls over shank's API
// (dllcalls.h), answering in the shapes SimiLive's server sends
// (Extensions/www/web_embed.tcl, ResponseTo), so the session layer can talk
// to a model running in the page as it talks to one on SimiLive.
//
// One model per engine instance: each model brings its own copy of support2's
// globals, and two dlopened into one instance collide (README, step 2). The
// page makes a fresh instance per model instead, so the state here is global.
//
// Built into the run-time library's main module by build-runtime.sh.

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>
#include <vector>
#include <map>
#include <dllcalls.h>
#include <backend.h>
#include <6d.h>
#include <emscripten.h>

// Raised by setup_randoms: the next reset or run starts the random numbers
// from the seed. The threaded path lowers it when its first job is done
// (check_thread); these single-threaded calls must do the same, or every
// call starts the stream again and each one draws the same numbers.
extern BOOLEAN rand_inits_updated;

static void* modelType = NULL;
static void* instance = NULL;
static std::string reply;            // what the last call returns as text
static std::map<std::string, void*> params;   // node id -> parameter slot
static bool firstReset = true;

static const char* CLASSES[] = {"SUBMODEL", "VARIABLE", "COMPARTMENT", "FLOW",
  "CONDITION", "CREATION", "REPRODUCTION", "IMMIGRATION", "LOSS", "ITERATION",
  "EVENT", "SQUIRT", "STATE"};
static const char* EVALS[] = {"EXOGENOUS", "DERIVED", "TABLE", "INPUT", "GHOST",
  "LIMIT", "RECALL", "BLOCK", "POPULATION", "GRID", "HONEYCOMB"};

static const char* typeName(int t) {
  switch (t) {
  case VALUELESS: return "VALUELESS";
  case REAL: return "REAL";
  case INTEGER: return "INTEGER";
  case FLAG: return "FLAG";
  default: return t <= ENUM_BASE ? "INTEGER" : "EXTERNAL";
  }
}

static void addJsonString(std::string& out, const char* s) {
  out += '"';
  for (const char* p = s ? s : ""; *p; ++p) {
    switch (*p) {
    case '"': out += "\\\""; break;
    case '\\': out += "\\\\"; break;
    case '\n': out += "\\n"; break;
    case '\t': out += "\\t"; break;
    case '\r': break;
    default: out += *p;
    }
  }
  out += '"';
}

static void addNumber(std::string& out, double v) {
  char buf[32];
  if (v != v) { out += "null"; return; }              // NaN is not JSON
  snprintf(buf, sizeof buf, "%.17g", v);
  if (!strchr(buf, 'n') && !strchr(buf, 'i')) out += buf; else out += "null";
}

// Size in bytes of one value of a data type, as the engine packs it
// (shank.cpp's size_for_data_type: a FLAG is one byte).
static int sizeOfType(int t) {
  return t == REAL ? sizeof(double) : t == FLAG ? sizeof(BOOLEAN) : sizeof(int);
}

static double numberAt(const char* p, int t) {
  if (t == REAL) { double d; memcpy(&d, p, sizeof d); return d; }
  if (t == FLAG) return *(const BOOLEAN*)p;
  int i; memcpy(&i, p, sizeof i); return i;
}

static void putNumber(char* p, int t, double v) {
  if (t == REAL) memcpy(p, &v, sizeof v);
  else if (t == FLAG) *(BOOLEAN*)p = v != 0;
  else { int i = (int)v; memcpy(p, &i, sizeof i); }
}

extern "C" {

EMSCRIPTEN_KEEPALIVE
const char* sx_load(const char* file) {
  char* problem = load_model((char*)file, (char*)"free", &modelType);
  if (problem) { reply = problem; free(problem); return reply.c_str(); }
  instance = fetch_top_instance(modelType, NULL);
  if (!instance) { reply = "Failed to create model instance"; return reply.c_str(); }
  // An instance that is never given a step loops forever (client5d.tcl).
  for (int st = 1; st < 8; st++) setstep(instance, 0.1, st);
  firstReset = true;
  return "";
}

// The component dictionary, as Describe sends it.
EMSCRIPTEN_KEEPALIVE
const char* sx_describe() {
  int count = get_node_count(modelType);
  std::map<std::string, std::string> idOfPath;
  std::string out = "{";
  bool first = true;
  for (int line = 1; line < count; ++line) {
    node_data_line* nl = get_data_line(modelType, line);
    char caption[1024] = "";
    int dims[32] = {0};
    enum_type_data* types[32];
    if (!searchinfo((char*)nl->name, modelType, caption, dims, types)) continue;
    std::string path = caption[0] == '/' ? caption : std::string("/") + caption;
    idOfPath[path] = nl->name;
    std::string parentPath = path.substr(0, path.rfind('/'));
    std::string tail = path.substr(path.rfind('/') + 1);

    if (!first) out += ", ";
    first = false;
    addJsonString(out, nl->name);
    out += ": {\"parent\": ";
    addJsonString(out, parentPath.empty() ? "#"
                  : idOfPath.count(parentPath) ? idOfPath[parentPath].c_str() : "#");
    out += ", \"text\": "; addJsonString(out, tail.c_str());
    out += ", \"captpath\": "; addJsonString(out, path.c_str());
    int cls = nl->compclass;
    std::string icon = std::string("images/")
      + (cls >= 0 && cls <= STATE ? CLASSES[cls] : "VARIABLE") + ".gif";
    out += ", \"icon\": "; addJsonString(out, icon.c_str());
    out += ", \"equation\": "; addJsonString(out, nl->strings[1]);
    out += ", \"comment\": "; addJsonString(out, nl->strings[3]);
    out += ", \"eval\": ";
    addJsonString(out, nl->eval >= 0 && nl->eval <= HONEYCOMB ? EVALS[nl->eval] : "DERIVED");
    char num[32];
    snprintf(num, sizeof num, "%g", nl->min);
    out += ", \"min\": "; addJsonString(out, num);
    snprintf(num, sizeof num, "%g", nl->max);
    out += ", \"max\": "; addJsonString(out, num);
    out += ", \"type\": "; addJsonString(out, typeName(nl->datatype));
    out += ", \"units\": "; addJsonString(out, nl->strings[2]);
    // dims as SimiLive writes them: a count, MEMBERS or RECORDS per level,
    // then 0; and an (empty) list of enum names per entry
    out += ", \"dims\": [";
    int n = 0;
    for (;; ++n) {
      if (n) out += ", ";
      int d = dims[n];
      if (d == MEMBERS) out += "\"MEMBERS\"";
      else if (d == RECORDS) out += "\"RECORDS\"";
      else { snprintf(num, sizeof num, "%d", d > 0 ? d : 0); out += num; }
      if (d == 0 || n == 30) break;
    }
    out += "], \"trans\": [";
    for (int k = 0; k <= n; ++k) out += k ? ", []" : "[]";
    out += "]}";
  }
  out += "}";
  reply = out;
  return reply.c_str();
}

EMSCRIPTEN_KEEPALIVE
void sx_setstep(int phase, double dt) {
  setstep(instance, dt, phase);
}

// Back to the start. After the first reset, slider values are kept: the
// engine's "slider rollover" (how_int -1), under which a starting value takes
// a parameter's value too, so no rebuild is needed for one.
// A reset of depth -2 seeds the random numbers, as go_reset does (the
// single-threaded reset does not, and every run would draw the same).
EMSCRIPTEN_KEEPALIVE
int sx_reset(double t0, int depth, unsigned int seed) {
  excpData* e;
  if (firstReset || depth == -2) setup_randoms(seed);
  if (firstReset) {
    e = reset(modelType, instance, t0, 0, -2);
    if (!(e && e->excpNo) && !params.empty())
      e = reset(modelType, instance, t0, -1, 0);
    firstReset = false;
  } else {
    e = reset(modelType, instance, t0, -1, depth < 0 ? 0 : depth);
  }
  ((ExecutingModel*)instance)->set_completion(2);
  rand_inits_updated = FALSE;
  return e ? e->excpNo : 0;
}

// Advance from `from` to `to`. Returns the exception number (0 for none);
// sx_stopped_at() is then where it stopped.
static double stoppedAt = 0;

EMSCRIPTEN_KEEPALIVE
int sx_execute(double from, double to) {
  excpData* e = execute(modelType, instance, 0, from, to, 0.0, 0, 0);
  // what the threaded path does as a step ends: populations become readable
  ((ExecutingModel*)instance)->set_completion(2);
  rand_inits_updated = FALSE;
  stoppedAt = to;
  if (e && e->excpNo) { stoppedAt = e->timeOfCrime; return e->excpNo; }
  return 0;
}

EMSCRIPTEN_KEEPALIVE
double sx_stopped_at() { return stoppedAt; }

// How many bytes one value of this shape takes where it sits inline
// (shank.cpp translate_dims): a fixed dimension, its count of the rest; a
// sparse array or records, one sizeAndPtr; a base type, its own size.
static size_t blockSize(const int* dims) {
  int d = dims[0];
  if (d > 0) return d * blockSize(dims + 1);
  if (d == SPARSEARRAY || d == OWNSIZED) return sizeof(sizeAndPtr);
  return sizeOfType(d);
}

static bool baseType(int t) {
  return t == REAL || t == INTEGER || t == FLAG || t <= ENUM_BASE;
}

// One value of shape `dims` at `p`, as JSON, to any depth — the shapes as
// shank.cpp's translate_dims makes them:
//   a base type          a number (null for NaN);
//   N (a fixed size)     [v1, …, vN]: a fixed membership's instances, or a
//                        variable's own array, numbered from 1 by readers;
//   SPARSEARRAY k        {"i": v, …} or {"i,j": v, …}: instances that come
//                        and go — a population's members (keys their own
//                        numbers, kept for their lives), an association's
//                        pairings (one index per role); with NO indices,
//                        a conditional submodel: its value, or null where
//                        it does not exist;
//   OWNSIZED (records)   [v1, …];
//   anything else        null (UNSTABLE: not readable mid-step).
static void writeValue(std::string& out, const int* dims, const char* p) {
  int d = dims[0];
  if (d > 0) {
    size_t step = blockSize(dims + 1);
    out += '[';
    for (int i = 0; i < d; ++i) {
      if (i) out += ", ";
      writeValue(out, dims + 1, p + i * step);
    }
    out += ']';
  } else if (d == SPARSEARRAY) {
    int k = dims[1];
    const int* rest = dims + 2;
    sizeAndPtr sp;
    memcpy(&sp, p, sizeof sp);
    // No indices: a conditional submodel, which is there or not — its value,
    // or null.
    if (k == 0) {
      if (sp.size < 1) out += "null"; else writeValue(out, rest, sp.ptr);
      return;
    }
    size_t stride = k * sizeof(int) + blockSize(rest);
    out += '{';
    for (int i = 0; i < sp.size; ++i) {
      const char* at = sp.ptr + i * stride;
      out += i ? ", \"" : "\"";
      for (int j = 0; j < k; ++j) {
        int idx;
        memcpy(&idx, at + j * sizeof(int), sizeof idx);
        char num[16];
        snprintf(num, sizeof num, "%s%d", j ? "," : "", idx);
        out += num;
      }
      out += "\": ";
      writeValue(out, rest, at + k * sizeof(int));
    }
    out += '}';
  } else if (d == OWNSIZED) {
    sizeAndPtr sp;
    memcpy(&sp, p, sizeof sp);
    size_t step = blockSize(dims + 1);
    out += '[';
    for (int i = 0; i < sp.size; ++i) {
      if (i) out += ", ";
      writeValue(out, dims + 1, sp.ptr + i * step);
    }
    out += ']';
  } else if (baseType(d)) {
    addNumber(out, numberAt(p, d));
  } else {
    out += "null";
  }
}

// One component's current value as JSON, whatever its shape (writeValue):
// a number; an array per fixed dimension; an object per variable one.
EMSCRIPTEN_KEEPALIVE
const char* sx_value(const char* nodeId) {
  nodeValues* v = get_raw_values((char*)nodeId, instance);
  reply = "null";
  if (!v) return reply.c_str();
  if (v->contents) {
    reply.clear();
    writeValue(reply, v->dimSpecs, v->contents);
    free_bloc_data(v->contents, v->dimSpecs);
  }
  delete v;
  return reply.c_str();
}

// The parameter slot for a node, made on first use.
static void* paramSlot(const char* nodeId) {
  void* h = params.count(nodeId) ? params[nodeId] : use_array_for_params(instance, (char*)nodeId);
  if (h) params[nodeId] = h;
  return h;
}

// A file parameter's values, taken from the next reset on: `n` numbers
// (doubles, as bytes), outermost dimension first — the instances of an
// enclosing fixed membership, then the parameter's own array, as the engine
// packs them. Returns n when they were taken; otherwise how many the
// parameter holds, or 0 for no slot and -1 for a shape not filled here (a
// population's, whose size is not fixed).
EMSCRIPTEN_KEEPALIVE
int sx_param_fill(const char* nodeId, const unsigned char* bytes, int n) {
  void* h = paramSlot(nodeId);
  if (!h) return 0;
  int* dims;
  char* where = get_param_ptr_and_dims(h, &dims);
  if (!where) return 0;
  int count = 1, k = 0;
  for (; dims[k] > 0; ++k) count *= dims[k];
  if (!is_base_type(dims[k])) return -1;
  if (count != n) return count;
  int t = dims[k], size = sizeOfType(t);
  for (int i = 0; i < n; ++i) {
    double v;
    memcpy(&v, bytes + i * sizeof v, sizeof v);
    putNumber(where + i * size, t, v);
  }
  return n;
}

// A file parameter with a level whose size comes from the data: membership by
// record (2026-12-09; Simile's RECORDS, OWNSIZED in the slot). `values`: its
// numbers (doubles), outermost first; `counts`: the size of each such level as
// it is met, depth first (ints). Packed as Simile's own parameter file holds
// it (`restore_param`, shank.cpp: a count before each records level, then
// typed values) and handed to `paste_param_data`, as Simile's Tcl does after
// reading a .spf. The submodel then has as many instances as records.
// Returns nValues when taken; -2 when values and counts do not agree; 0 for
// no slot.
static bool packSized(int* dims, const unsigned char* values, int nValues, int& vi,
                      const unsigned char* counts, int nCounts, int& ci, std::vector<unsigned char>& out) {
  int* sub = dims;
  int reps = 1;
  while (*sub > 0) reps *= *sub++;
  if (is_base_type(*sub)) {
    int t = *sub, size = sizeOfType(t);
    for (int i = 0; i < reps; ++i) {
      if (vi >= nValues) return false;
      double v;
      memcpy(&v, values + (vi++) * sizeof v, sizeof v);
      size_t at = out.size();
      out.resize(at + size);
      putNumber((char*)out.data() + at, t, v);
    }
    return true;
  }
  for (int i = 0; i < reps; ++i) {           // a level sized by the data
    if (ci >= nCounts) return false;
    int c;
    memcpy(&c, counts + (ci++) * sizeof c, sizeof c);
    size_t at = out.size();
    out.resize(at + sizeof c);
    memcpy(out.data() + at, &c, sizeof c);
    int saved = *sub;
    *sub = c;                                 // as restore_param reads it
    bool ok = c > 0 && packSized(sub, values, nValues, vi, counts, nCounts, ci, out);
    *sub = saved;
    if (!ok && c > 0) return false;
  }
  return true;
}

EMSCRIPTEN_KEEPALIVE
int sx_param_sized(const char* nodeId, const unsigned char* values, int nValues,
                   const unsigned char* counts, int nCounts) {
  void* h = paramSlot(nodeId);
  if (!h) return 0;
  int* dims;
  get_param_ptr_and_dims(h, &dims);
  std::vector<unsigned char> holder;
  int vi = 0, ci = 0;
  if (!packSized(dims, values, nValues, vi, counts, nCounts, ci, holder)
      || vi != nValues || ci != nCounts) return -2;
  paste_param_data(h, holder.data());
  return nValues;
}

// A VARIABLE parameter's values over time (eval INPUT only: its slot is a
// VarParamData, shank.cpp): `nTimes` time points (doubles, in the run's own
// time — days, as the session sends times — divided by `interval`), each
// with `perPoint` values (doubles) packed as sx_param_fill's. Between points
// `fill` says what the run sees: 0 the last point's values, 1 the closest
// point's, 2 interpolated (USE_LAST, USE_CLOSEST, INTERPOLATE). Before the
// first point, the parameter's own value (its equation, or a slider's).
// `wrap` > 0: the points repeat every `wrap`, in the points' own units
// (Simile's wrap time: 365 with an interval of a day repeats yearly).
// Replaces any series it had. Returns perPoint when taken; otherwise how many
// values a point holds, 0 for no slot, -1 for a shape not filled here.
EMSCRIPTEN_KEEPALIVE
int sx_param_series(const char* nodeId, const unsigned char* times, int nTimes,
                    const unsigned char* values, int perPoint, int fill, double interval,
                    double wrap) {
  void* h = paramSlot(nodeId);
  if (!h) return 0;
  int* dims;
  if (!get_param_ptr_and_dims(h, &dims)) return 0;
  int count = 1, k = 0;
  for (; dims[k] > 0; ++k) count *= dims[k];
  if (!is_base_type(dims[k])) return -1;
  if (count != perPoint) return count;
  int t = dims[k], size = sizeOfType(t);
  clear_time_point_elts(h);
  *get_fill_ptr(h) = fill;
  *get_interval_ptr(h) = interval > 0 ? interval : 1.0;
  *get_wrap_ptr(h) = wrap > 0 ? wrap : 0.0;
  for (int p = 0; p < nTimes; ++p) {
    double when;
    memcpy(&when, times + p * sizeof when, sizeof when);
    create_time_point(h, when);
    int* ptDims;
    char** at = get_timepoint_ptr_and_dims(h, when, &ptDims);
    if (!at || !*at) return 0;
    for (int i = 0; i < perPoint; ++i) {
      double v;
      memcpy(&v, values + (p * perPoint + i) * sizeof v, sizeof v);
      putNumber(*at + i * size, t, v);
    }
  }
  return perPoint;
}

// A variable parameter's values over time taken away (sx_param_series's),
// leaving its current value — a slider's, or one given for the whole run.
EMSCRIPTEN_KEEPALIVE
void sx_param_unseries(const char* nodeId) {
  if (params.count(nodeId)) clear_time_point_elts(params[nodeId]);
}

// A slider's value for a parameter, taken from the next reset on.
EMSCRIPTEN_KEEPALIVE
int sx_param(const char* nodeId, double value) {
  void* h = paramSlot(nodeId);
  if (!h) return 0;
  int* dims;
  char* where = get_param_ptr_and_dims(h, &dims);
  if (!where || dims[0] != REAL) return 0;
  memcpy(where, &value, sizeof value);
  return 1;
}

// Back to the model's own value.
EMSCRIPTEN_KEEPALIVE
void sx_param_clear(const char* nodeId) {
  if (!params.count(nodeId)) return;
  forget_param_array(params[nodeId]);
  params.erase(nodeId);
}

EMSCRIPTEN_KEEPALIVE
void sx_exit() {
  if (modelType) myexit(modelType, instance);
  modelType = instance = NULL;
  params.clear();
}

}
