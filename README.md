# GameGo API

GameGo API is a REST API for an online store that sells video games, consoles, and accessories. It stores and manages items, warehouses, employees, and customers in MongoDB.

## Features

- Manage inventory items
- Manage warehouses
- Manage employees
- Manage customers
- View API documentation with Swagger
- Health check at `/`

## Requirements

- Node.js 20.19 or newer
- MongoDB
- A MongoDB connection string

## Setup

1. Install dependencies:

```sh
npm install
```

The API is available at `http://localhost:3000`. Open `http://localhost:3000/api-docs` to view the Swagger documentation.

## GitHub sign-in in Swagger

1. Register a GitHub **OAuth App**. On Render, use
   `https://gamego-api.onrender.com/` as the homepage and
   `https://gamego-api.onrender.com/github/callback` as the redirect URI.
   For local sign-in, register `http://127.0.0.1:3000/github/callback` and open
   the API on `127.0.0.1` as well. Use exact redirect matching and leave Device
   Flow off. The server fetches the profile at sign-in and does not store GitHub
   tokens or use refresh tokens.
2. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL`, and
   `SESSION_SECRET` in the Render service's Environment settings or in a local
   `.env` using `.env.example`. Generate a separate random session secret
   per environment. The callback defaults to the Render service URL or the
   local loopback address with the configured port.
3. Open `/github` directly in the same browser you use for Swagger. Approve
   GitHub sign-in and the callback will return you to `/api-docs/`.
4. Run **GET /auth/me** in Swagger to see your profile. To sign out, copy its
   `csrfToken` into Swagger's **Authorize** dialog and run **POST /auth/logout**.
   The browser sends the session cookie automatically.

OAuth uses MongoDB collections `oauth_users` and `oauth_sessions`. The
database role needs write access and permission to create the TTL index on
`oauth_sessions.expiresAt`. If OAuth settings are missing, `/github` and
`/github/callback` return `503`. The existing resource routes retain their
current access behavior.

## API Routes

| Resource   | Base path     |
| ---------- | ------------- |
| Items      | `/items`      |
| Warehouses | `/warehouses` |
| Employees  | `/employees`  |
| Customers  | `/customers`  |

Each resource supports `GET`, `POST`, `PUT`, and `DELETE` operations where implemented. Use the Swagger page for request bodies and route details.

Common examples:

- `GET /` - Check whether the API is running
- `GET /items` - Get all items
- `GET /warehouses` - Get all warehouses
- `GET /employees` - Get all employees
- `GET /customers` - Get all customers

Most single-record routes use a MongoDB 24-character hexadecimal ID.

## Testing

Run the test suite with:

```sh
npm test
```

The tests cover the customer, employee, item, and warehouse resources.

## REST Client Examples

The project includes example requests in:

- `items.rest`
- `warehouses.rest`

Open these files in VS Code with the REST Client extension. Replace `baseUrl` if the API is running on a different port or host. Use a development database because create, update, and delete requests change stored data.

## Team

- Jesus Tortolero - GitHub management and validation
- Casey Owens - MongoDB and Render
- Zach Jones - Endpoints and OAuth
- Nnanna Uko - Error handling and testing
