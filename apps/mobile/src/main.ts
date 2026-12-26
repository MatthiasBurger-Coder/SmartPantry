import { Component, isDevMode, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideServiceWorker } from '@angular/service-worker';
import { isBackendReady } from '@smartpantry/api';

@Component({
  selector: 'app-root',
  template: `
    <main>
      <header class="sp-brand">SmartPantry</header>
      <section class="sp-card">
        <h1>Verbindung</h1>
        <p role="status" class="sp-badge" [class.sp-badge--success]="ready() === true"
           [class.sp-badge--error]="ready() === false">
          {{ ready() === null ? 'Prüfe Verbindung …' : ready() ? 'Server bereit' : 'Server nicht verfügbar' }}
        </p>
        <button class="sp-button" [disabled]="ready() === null" (click)="check()">Erneut prüfen</button>
      </section>
    </main>
  `
})
class MobileApp {
  readonly ready = signal<boolean | null>(null);

  ngOnInit() {
    this.check();
  }

  async check() {
    this.ready.set(null);
    this.ready.set(await isBackendReady());
  }
}

bootstrapApplication(MobileApp, {
  providers: [provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() })]
}).catch(console.error);
