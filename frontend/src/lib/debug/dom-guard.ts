declare global {
  interface Window {
    __domRemoveChildGuardInstalled?: boolean;
    __lastDomRemoveChildMismatch?: {
      parent: string;
      child: string;
      childParent: string;
      timestamp: string;
    };
  }
}

function describeNode(node: Node | null): string {
  if (!node) return 'null';

  if (node instanceof Element) {
    const id = node.id ? `#${node.id}` : '';
    const className =
      typeof node.className === 'string' && node.className.trim()
        ? `.${node.className.trim().replace(/\s+/g, '.')}`
        : '';
    return `<${node.tagName.toLowerCase()}${id}${className}>`;
  }

  return node.nodeName;
}

export function installDomRemoveChildGuard(): void {
  if (typeof window === 'undefined') return;
  if (window.__domRemoveChildGuardInstalled) return;

  const nativeRemoveChild = Node.prototype.removeChild;

  Node.prototype.removeChild = function removeChildWithGuard<T extends Node>(
    child: T,
  ): T {
    if (child.parentNode !== this) {
      const payload = {
        parent: describeNode(this),
        child: describeNode(child),
        childParent: describeNode(child.parentNode),
        timestamp: new Date().toISOString(),
      };

      window.__lastDomRemoveChildMismatch = payload;

      console.group('[DOM Guard] removeChild mismatch detected');
      console.error(payload);
      console.trace('[DOM Guard] stack');
      console.groupEnd();
    }

    return nativeRemoveChild.call(this, child) as T;
  };

  window.__domRemoveChildGuardInstalled = true;
}

