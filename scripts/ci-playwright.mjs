// Playwright akzeptiert standardmäßig auch übersprungene Tests und erwartete Fehler.
export default class RequiredTests {
  onBegin(_config, suite) {
    this.tests = suite.allTests();
  }

  onEnd() {
    const missing = this.tests.filter(test => test.expectedStatus !== 'passed' ||
      test.results.length !== 1 || test.results[0].status !== 'passed');
    if (!this.tests.length || missing.length) {
      console.error('Pflichtprüfungen fehlen oder sind fehlgeschlagen:', missing.map(t => t.title));
      return { status: 'failed' };
    }
  }
}
