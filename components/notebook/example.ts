import { LOOK, newEntry, newSection, type Notebook } from '@/lib/notebook/model'

/** A small notebook to look at before adding any code. Written for this page. */
export const example = (): Notebook => ({
  team: 'Team Example',
  school: 'Example University',
  members: '',
  look: LOOK,
  items: [
    newSection('Setup', [newEntry('Template', 'cpp', TEMPLATE), newEntry('Stress test', 'sh', STRESS)]),
    newSection('Data structures', [newEntry('Disjoint sets', 'cpp', DSU), newEntry('Fenwick tree', 'cpp', FENWICK)]),
    newSection('Graphs', [newEntry('Shortest paths', 'cpp', DIJKSTRA)]),
    newSection('Strings', [newEntry('Prefix function', 'py', PREFIX)]),
    newSection('Math', [newEntry('Modular power', 'cpp', POWER), newEntry('Formulas', 'md', FORMULAS)]),
  ],
})

const TEMPLATE = `#include <bits/stdc++.h>
using namespace std;
using ll = long long;

int main() {
  cin.tie(nullptr)->sync_with_stdio(false);
  int tests = 1;
  cin >> tests;
  while (tests--) {
    // solve one case
  }
}
`
const STRESS = `# Compares a fast answer with a slow one until they differ.
g++ -O2 -o fast fast.cpp
g++ -O2 -o slow slow.cpp
g++ -O2 -o gen gen.cpp
for i in $(seq 1 1000); do
  ./gen $i > in
  ./fast < in > out1
  ./slow < in > out2
  if ! cmp -s out1 out2; then echo "Differs on seed $i"; break; fi
done
`
const DSU = `// Joins groups. Nearly O(1) for each call.
struct Groups {
  vector<int> up;  // below zero: a root, and minus the size
  explicit Groups(int n) : up(n, -1) {}

  int root(int v) { return up[v] < 0 ? v : up[v] = root(up[v]); }
  int size(int v) { return -up[root(v)]; }

  bool join(int a, int b) {
    a = root(a), b = root(b);
    if (a == b) return false;
    if (up[a] > up[b]) swap(a, b);
    up[a] += up[b];
    up[b] = a;
    return true;
  }
};
`
const FENWICK = `// Adds to one place and sums a prefix, both in O(log n).
template <class T>
struct Fenwick {
  vector<T> sum;
  explicit Fenwick(int n) : sum(n + 1) {}

  void add(int i, T by) {
    for (i++; i < (int)sum.size(); i += i & -i) sum[i] += by;
  }
  // [0, i)
  T before(int i) const {
    T all{};
    for (; i > 0; i -= i & -i) all += sum[i];
    return all;
  }
  T range(int from, int to) const { return before(to) - before(from); }
};
`
const DIJKSTRA = `// Distances from one node, for weights of zero or more. O(m log n)
vector<ll> distances(const vector<vector<pair<int, ll>>>& edges, int start) {
  const ll FAR = LLONG_MAX;
  vector<ll> best(edges.size(), FAR);
  priority_queue<pair<ll, int>, vector<pair<ll, int>>, greater<>> next;
  next.emplace(best[start] = 0, start);
  while (!next.empty()) {
    auto [d, v] = next.top();
    next.pop();
    if (d > best[v]) continue;
    for (auto [to, w] : edges[v]) {
      if (d + w < best[to]) next.emplace(best[to] = d + w, to);
    }
  }
  return best;
}
`
const PREFIX = `def prefix(text):
    """For each place, the longest border of the text up to there."""
    out = [0] * len(text)
    k = 0
    for i in range(1, len(text)):
        while k and text[i] != text[k]:
            k = out[k - 1]
        if text[i] == text[k]:
            k += 1
        out[i] = k
    return out


def find(word, text):
    # "\\0" is in neither of them
    joined = prefix(word + "\\0" + text)
    n = len(word)
    return [i - 2 * n for i, k in enumerate(joined) if k == n]
`
const POWER = `const ll MOD = 1'000'000'007;

ll power(ll base, ll exp) {
  ll result = 1;
  for (base %= MOD; exp > 0; exp >>= 1) {
    if (exp & 1) result = result * base % MOD;
    base = base * base % MOD;
  }
  return result;
}
// MOD has to be prime
ll inverse(ll a) { return power(a, MOD - 2); }
`
const FORMULAS = `**Counting**

$$\\binom{n}{k} = \\binom{n-1}{k-1} + \\binom{n-1}{k}, \\qquad \\sum_{k=0}^{n} \\binom{n}{k} = 2^n$$

- Stars and bars: $\\binom{n+k-1}{k-1}$ ways to split $n$ into $k$ parts of zero or more.
- Catalan numbers: $C_n = \\frac{1}{n+1}\\binom{2n}{n}$

**Sums**

$$\\sum_{i=1}^{n} i^2 = \\frac{n(n+1)(2n+1)}{6}, \\qquad \\sum_{i=0}^{n-1} r^i = \\frac{r^n - 1}{r - 1}$$

**Number theory:** if $\\gcd(a, m) = 1$ then $a^{\\varphi(m)} \\equiv 1 \\pmod m$.
`
