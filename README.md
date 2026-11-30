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
