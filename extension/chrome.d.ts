interface ChromeTab {
  id?: number;
}

declare const chrome: {
  tabs: {
    query(query: { active: boolean; currentWindow: boolean }): Promise<ChromeTab[]>;
  };
  scripting: {
    executeScript<T>(injection: {
      target: { tabId: number };
      world: 'MAIN';
      func: (...args: string[]) => T;
      args: string[];
    }): Promise<Array<{ result?: T }>>;
  };
};
