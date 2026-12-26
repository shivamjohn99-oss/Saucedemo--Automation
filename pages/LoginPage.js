'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { config } = require('../utils/testData');

class LoginPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);

    this.usernameInput = page.getByTestId('username');
    this.passwordInput = page.getByTestId('password');
    this.loginButton = page.getByTestId('login-button');
    this.errorMessage = page.getByTestId('error');
  }

  async open() {
    await this.page.goto(config.baseUrl);
    await this.expectLoaded();
  }

  async expectLoaded() {
    await expect(this.usernameInput, 'Username field should be visible').toBeVisible();
    await expect(this.passwordInput, 'Password field should be visible').toBeVisible();
    await expect(this.loginButton, 'Login button should be enabled').toBeEnabled();
  }

  /**
   * Does not assert the outcome, so the same method serves both positive and
   * negative scenarios.
   */
  async login(username, password) {
    await this.usernameInput.fill(username);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
  }

  async expectLoginError(expectedMessage) {
    await expect(this.errorMessage, 'Login error banner should be visible').toBeVisible();
    await expect(this.errorMessage, 'Login error text should match').toHaveText(expectedMessage);
    await expect(this.page, 'A rejected login must not leave the login page').toHaveURL(/\/$|index\.html/);
  }
}

module.exports = { LoginPage };
